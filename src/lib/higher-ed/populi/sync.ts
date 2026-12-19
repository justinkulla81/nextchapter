// The nightly Populi sync for one college (and "Sync now"). Read only: nothing is written to Populi. Everyone with
// the college's chosen tag is read each night (1,000 a page, 1.3 s apart for Populi's rate limit). Deceased people and
// private profiles are left out and marked do-not-contact if the roster already holds them.
//
// Data use: the held roster fields of the people read (~200 B each; 20k alumni ~4 MB a night). Reads from Populi are
// not database egress. API calls: one per 1,000 people (20k alumni: 20 calls, about 30 s).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { PopuliAuthError, PopuliSession } from './client'
import { rosterRecord, tagFilter } from './map'

const MAX_ROWS = 150_000

export type PopuliSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncPopuli(institutionId: string, opts: { createdBy?: string } = {}): Promise<PopuliSyncResult> {
  const result: PopuliSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionPopuliConnection.findUnique({ where: { institutionId }, select: { id: true, host: true, apiKey: true, tagId: true, tagName: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  try {
    const session = new PopuliSession({ host: c.host, key: decryptToken(c.apiKey) })
    const records = new Map<string, Record<string, unknown>>()
    const gone: string[] = []
    for await (const rows of session.people(tagFilter({ id: c.tagId, name: c.tagName }), MAX_ROWS + 1)) {
      result.read += rows.length
      if (result.read > MAX_ROWS) throw new Error(`More than ${MAX_ROWS.toLocaleString('en-US')} people have the tag “${c.tagName}”. Use a narrower tag.`)
      for (const row of rows) {
        const r = rosterRecord(row)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if ((r.skip === 'deceased' || r.skip === 'private') && r.externalId) gone.push(r.externalId)
        } else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'Populi sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionPopuliConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionPopuliConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof PopuliAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
