// The nightly HubSpot sync for one college (and "Sync now"). Read only: nothing is written to HubSpot. Everyone in the
// college's contact list is read each night (members 250 a page, contacts 100 a call). The account's properties are
// matched each night, so the college can add a class year or student ID property without reconnecting. Deceased
// contacts are left out and marked do-not-contact if the roster already holds them; email opt-out carries over.
//
// Data use: the held roster fields of the people in the list (~200 B each; 20k alumni ~4 MB a night). Reads from
// HubSpot are not database egress. API calls: about 1 per 70 contacts (20k: ~290 calls, about a minute).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { HubSpotAuthError, HubSpotSession } from './client'
import { chooseFields, propertyList, rosterRecord } from './map'

const MAX_ROWS = 150_000

export type HubSpotSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncHubSpot(institutionId: string, opts: { createdBy?: string } = {}): Promise<HubSpotSyncResult> {
  const result: HubSpotSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionHubSpotConnection.findUnique({ where: { institutionId }, select: { id: true, serviceKey: true, listId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new HubSpotSession(decryptToken(c.serviceKey))
    const m = chooseFields(await session.contactProperties())
    const records = new Map<string, Record<string, unknown>>()
    const gone: string[] = []
    for await (const contacts of session.contacts(c.listId, propertyList(m), MAX_ROWS + 1)) {
      result.read += contacts.length
      if (result.read > MAX_ROWS) throw new Error(`The list has more than ${MAX_ROWS.toLocaleString('en-US')} contacts. Use a narrower list.`)
      for (const contact of contacts) {
        const r = rosterRecord(contact, m, affiliation)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if (r.skip === 'deceased' && r.externalId) gone.push(r.externalId)
        } else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'HubSpot sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionHubSpotConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionHubSpotConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof HubSpotAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
