// The nightly Anthology Student sync for one college (and "Sync now"). Read only: nothing is written to Anthology.
// The students the college's filter returns are read in full each night (500 a page); fields are matched on the first
// record each night, so the college can add fields without reconnecting. Deceased and FERPA-restricted students are left
// out and marked do-not-contact if the roster already holds them.
//
// Data use: the held roster fields of the people read (~200 B each; 20k alumni ~4 MB a night). Reads from Anthology
// are not database egress.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { AnthologyStudentAuthError, AnthologyStudentSession } from './client'
import { chooseFields, rosterRecord, selectList, type FieldMap } from './map'

const MAX_ROWS = 150_000

export type AnthologyStudentSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

/** The field map from one record the filter returns, or an error a person can act on. Null map: the filter returns nobody. */
export async function anthologyStudentFields(session: AnthologyStudentSession, filter: string): Promise<{ fields: FieldMap | null } | { error: string }> {
  const row = await session.sample(filter)
  if (!row) return { fields: null }
  const m = chooseFields(Object.keys(row))
  if ('missing' in m) return { error: `The students the key can read have no ${m.missing.join(' or ')} field. Check the key’s staff member can read Common.Student.` }
  return { fields: m }
}

export async function syncAnthologyStudent(institutionId: string, opts: { createdBy?: string } = {}): Promise<AnthologyStudentSyncResult> {
  const result: AnthologyStudentSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionAnthologyStudentConnection.findUnique({ where: { institutionId }, select: { id: true, apiRoot: true, applicationKey: true, filter: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new AnthologyStudentSession({ root: c.apiRoot, key: decryptToken(c.applicationKey) })
    const f = await anthologyStudentFields(session, c.filter)
    if ('error' in f) throw new Error(f.error)
    const records = new Map<string, Record<string, unknown>>()
    const gone: string[] = []
    if (f.fields) {
      const m = f.fields
      for await (const rows of session.pages(c.filter, selectList(m), MAX_ROWS + 1)) {
        result.read += rows.length
        if (result.read > MAX_ROWS) throw new Error(`The filter returns more than ${MAX_ROWS.toLocaleString('en-US')} students. Narrow it.`)
        for (const row of rows) {
          const r = rosterRecord(row, m, affiliation)
          if ('skip' in r) {
            result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
            if ((r.skip === 'deceased' || r.skip === 'confidential') && r.externalId) gone.push(r.externalId)
          } else {
            const id = String(r.record.external_id)
            if (!records.has(id)) records.set(id, r.record)
          }
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'Anthology Student sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionAnthologyStudentConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionAnthologyStudentConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof AnthologyStudentAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
