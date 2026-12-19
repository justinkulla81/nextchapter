// The nightly PeopleSoft Campus Solutions sync for one college (and "Sync now"). Read only: nothing is written to
// PeopleSoft. The college's public query is run in full each night; its fields are matched by PeopleSoft name on the
// first row, so the college can change the query without reconnecting. Deceased (DT_OF_DEATH) and FERPA-restricted
// people are left out and marked do-not-contact if the roster already holds them.
//
// Data use: the held roster fields of the people the query returns (~200 B each; 20k alumni ~4 MB a night). Reads from
// PeopleSoft are not database egress.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { PeopleSoftAuthError, runQuery, type PeopleSoftLogin } from './client'
import { chooseFields, rosterRecord, type FieldMap } from './map'

export const MAX_ROWS = 150_000

export type PeopleSoftSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

/** Runs the query and matches its fields. `max` rows at most; more than MAX_ROWS is an error. */
export async function readQuery(url: string, login: PeopleSoftLogin, max = MAX_ROWS + 1): Promise<{ rows: Record<string, unknown>[]; fields: FieldMap | null }> {
  const r = await runQuery(url, login, max)
  if (r.rows.length > MAX_ROWS) throw new Error(`The query returns more than ${MAX_ROWS.toLocaleString('en-US')} people. Narrow it in Query Manager.`)
  if (!r.rows.length) return { rows: [], fields: null }
  const m = chooseFields(Object.keys(r.rows[0]))
  if ('missing' in m) throw new Error(`The query has no ${m.missing.join(', ')} field. Add it in Query Manager.`)
  return { rows: r.rows, fields: m }
}

export async function syncPeopleSoft(institutionId: string, opts: { createdBy?: string } = {}): Promise<PeopleSoftSyncResult> {
  const result: PeopleSoftSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionPeopleSoftConnection.findUnique({ where: { institutionId }, select: { id: true, queryUrl: true, username: true, password: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const q = await readQuery(c.queryUrl, { username: decryptToken(c.username), password: decryptToken(c.password) })
    result.read = q.rows.length
    const records = new Map<string, Record<string, unknown>>()
    const gone: string[] = []
    if (q.fields) {
      for (const row of q.rows) {
        const r = rosterRecord(row, q.fields, affiliation)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if ((r.skip === 'deceased' || r.skip === 'confidential') && r.externalId) gone.push(r.externalId)
        } else {
          // A query that joins plans or degrees returns a person once per row: keep the first.
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'PeopleSoft sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionPeopleSoftConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionPeopleSoftConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof PeopleSoftAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
