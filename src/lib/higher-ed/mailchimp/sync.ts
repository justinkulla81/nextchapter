// The nightly Mailchimp sync for one college (and "Sync now"). Read only: nothing is written to Mailchimp.
// Each run reads the chosen audience's members (1,000 a call) and brings them in as alumni or students (as the college
// set), with a student ID merge field as the student ID when the audience has one. Bounced (cleaned) and archived
// members are left out; members who unsubscribed carry over as do not contact. Someone the roster already holds as an
// alum stays an alum.
//
// Data use: the held roster fields of the audience's people (~200 B each; 20k people ~4 MB a night). Reads from
// Mailchimp are not database egress. API calls: 2 plus 1 per 1,000 people (20k: ~22 calls).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { MailchimpAuthError, MailchimpSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000

export type MailchimpSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncMailchimp(institutionId: string, opts: { createdBy?: string } = {}): Promise<MailchimpSyncResult> {
  const result: MailchimpSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionMailchimpConnection.findUnique({ where: { institutionId }, select: { id: true, apiKey: true, listId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new MailchimpSession(decryptToken(c.apiKey))
    const map = await session.fieldMap(c.listId)
    const records = new Map<string, Record<string, unknown>>()
    for await (const members of session.members(c.listId)) {
      result.read += members.length
      if (result.read > MAX_ROWS) throw new Error(`The audience has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller audience.`)
      for (const m of members) {
        const r = rosterRecord(m, map, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Mailchimp sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionMailchimpConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionMailchimpConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof MailchimpAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
