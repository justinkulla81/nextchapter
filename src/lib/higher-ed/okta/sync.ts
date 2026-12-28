// The nightly Okta group sync for one college (and "Sync now"). Read only: nothing is written to Okta.
// Each run reads the group's members (200 a page) and brings them in as alumni or students (as the college set), with
// employeeNumber as the student ID. Deactivated and suspended accounts are left out; someone the roster already holds as
// an alum stays an alum.
//
// Data use: the held roster fields of the group's people (~200 B each; 20k people ~4 MB a night). Reads from Okta
// are not database egress. API calls: 1 per 200 people (20k: ~100 calls).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { OktaAuthError, OktaSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000

export type OktaSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncOkta(institutionId: string, opts: { createdBy?: string } = {}): Promise<OktaSyncResult> {
  const result: OktaSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionOktaConnection.findUnique({ where: { institutionId }, select: { id: true, host: true, apiToken: true, groupId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new OktaSession({ host: c.host, apiToken: decryptToken(c.apiToken) })
    const records = new Map<string, Record<string, unknown>>()
    for await (const users of session.members(c.groupId)) {
      result.read += users.length
      if (result.read > MAX_ROWS) throw new Error(`The group has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller group.`)
      for (const u of users) {
        const r = rosterRecord(u, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Okta sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionOktaConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionOktaConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof OktaAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
