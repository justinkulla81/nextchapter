// The nightly Constant Contact sync for one college (and "Sync now"). Read only: nothing is written to Constant Contact.
// Each run trades the saved refresh token for a day's access token, reads the chosen list's contacts (500 a call) and
// brings them in as alumni or students (as the college set), with a student ID custom field as the student ID when
// the account has one. Contacts who unsubscribed carry over as do not contact. Someone the roster already holds as an
// alum stays an alum.
//
// Data use: the held roster fields of the list's people (~200 B each; 20k people ~4 MB a night). Reads from Constant
// Contact are not database egress. API calls: 2 plus 1 per 500 people (20k: ~42 calls).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { ConstantContactAuthError, freshSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000

export type ConstantContactSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncConstantContact(institutionId: string, opts: { createdBy?: string } = {}): Promise<ConstantContactSyncResult> {
  const result: ConstantContactSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionConstantContactConnection.findUnique({
    where: { institutionId },
    select: { id: true, clientId: true, clientSecret: true, refreshToken: true, listId: true, affiliation: true, status: true, connectedBy: true },
  })
  if (!c || c.status !== 'CONNECTED' || !c.refreshToken) return { ...result, error: 'Not connected.' }
  if (!c.listId) return { ...result, error: 'Pick the contact list to bring in first.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = await freshSession({ ...c, refreshToken: c.refreshToken })
    const map = await session.fieldMap()
    const records = new Map<string, Record<string, unknown>>()
    for await (const contacts of session.contacts(c.listId)) {
      result.read += contacts.length
      if (result.read > MAX_ROWS) throw new Error(`The list has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller list.`)
      for (const x of contacts) {
        const r = rosterRecord(x, map, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Constant Contact sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionConstantContactConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionConstantContactConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof ConstantContactAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
