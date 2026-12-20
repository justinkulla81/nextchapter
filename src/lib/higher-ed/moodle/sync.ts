// The nightly Moodle sync for one college (and "Sync now"). Read only: nothing is written to Moodle. Each run reads the
// chosen cohort's member IDs, then their details 100 a call, and brings them in as alumni or students (as the college
// set). Suspended accounts are left out; someone the roster already holds as an alum stays an alum.
//
// Data use: the held roster fields of the cohort's people (~200 B each; 20k people ~4 MB a night). Reads from Moodle are
// not database egress. API calls: 1 per 100 people plus 1 (20k: ~200 calls).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { MoodleAuthError, MoodleSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000
const BUDGET_MS = 230_000

export type MoodleSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncMoodle(institutionId: string, opts: { createdBy?: string } = {}): Promise<MoodleSyncResult> {
  const result: MoodleSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionMoodleConnection.findUnique({ where: { institutionId }, select: { id: true, baseUrl: true, token: true, cohortId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new MoodleSession({ base: c.baseUrl, token: decryptToken(c.token) })
    const ids = await session.memberIds(c.cohortId)
    if (ids.length > MAX_ROWS) throw new Error(`The cohort has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller cohort.`)
    const users = await session.users(ids, Date.now() + BUDGET_MS)
    result.read = ids.length
    if (users.length < ids.length) result.skipped.not_visible = ids.length - users.length
    const records = new Map<string, Record<string, unknown>>()
    for (const u of users) {
      const r = rosterRecord(u, affiliation)
      if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
      else {
        const id = String(r.record.external_id)
        if (!records.has(id)) records.set(id, r.record)
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Moodle sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionMoodleConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionMoodleConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof MoodleAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
