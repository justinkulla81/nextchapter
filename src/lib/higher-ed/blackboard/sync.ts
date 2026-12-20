// The nightly Blackboard Learn sync for one college (and "Sync now"). Read only: nothing is written to Blackboard.
// Each run reads the users in the institution role the college picked (100 a page) and brings them in as alumni or
// students (as the college set), with the Learn student ID (else the external ID) as the student ID. Someone the roster
// already holds as an alum stays an alum.
//
// Data use: the held roster fields of the role's people (~200 B each; 20k people ~4 MB a night). Reads from Blackboard
// are not database egress. API calls: 1 per 100 people plus the token (20k: ~201 calls, under Blackboard's daily quota).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { LearnAuthError, LearnSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000
const BUDGET_MS = 230_000

export type BlackboardSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; partial?: boolean; error?: string }

export async function syncBlackboard(institutionId: string, opts: { createdBy?: string } = {}): Promise<BlackboardSyncResult> {
  const result: BlackboardSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionBlackboardConnection.findUnique({ where: { institutionId }, select: { id: true, host: true, appKey: true, appSecret: true, roleId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const deadline = Date.now() + BUDGET_MS
  try {
    const session = new LearnSession({ host: c.host, appKey: c.appKey, appSecret: decryptToken(c.appSecret) })
    const records = new Map<string, Record<string, unknown>>()
    for await (const users of session.users(c.roleId)) {
      result.read += users.length
      if (result.read > MAX_ROWS) throw new Error(`The role has more than ${MAX_ROWS.toLocaleString('en-US')} people. Pick a smaller role.`)
      for (const u of users) {
        const r = rosterRecord(u, c.roleId, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
      if (Date.now() > deadline) {
        result.partial = true
        break
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Blackboard sync', createdBy: opts.createdBy ?? c.connectedBy }))
    const note = result.partial ? `Blackboard answered slowly: the run stopped after ${result.read.toLocaleString('en-US')} people and brought those in.` : null
    await prisma.institutionBlackboardConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: note } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionBlackboardConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof LearnAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
