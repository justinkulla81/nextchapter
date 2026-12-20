// The nightly Canvas sync for one college (and "Sync now"). Read only: nothing is written to Canvas. Each run trades the
// saved refresh token for an hour's access token, lists the root account's users with a student enrollment (100 a
// page) and brings them in as students: email, name and the student ID from the college's records system
// (sis_user_id). Someone the roster already holds as an alum stays an alum.
//
// Data use: the held roster fields of the students read (~200 B each; 20k students ~4 MB a night). Reads from Canvas
// are not database egress. API calls: 1 per 100 students (20k: ~200 calls).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { CanvasAuthError, refreshAccess, students } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000

export type CanvasSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncCanvas(institutionId: string, opts: { createdBy?: string } = {}): Promise<CanvasSyncResult> {
  const result: CanvasSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionCanvasConnection.findUnique({ where: { institutionId }, select: { id: true, host: true, clientId: true, clientSecret: true, refreshToken: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED' || !c.refreshToken) return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  try {
    const app = { host: c.host, clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) }
    const { accessToken } = await refreshAccess(app, decryptToken(c.refreshToken))
    const records = new Map<string, Record<string, unknown>>()
    for await (const users of students(c.host, accessToken, MAX_ROWS + 1)) {
      result.read += users.length
      if (result.read > MAX_ROWS) throw new Error(`Canvas has more than ${MAX_ROWS.toLocaleString('en-US')} students. Ask us to raise the limit.`)
      for (const u of users) {
        const r = rosterRecord(u)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Canvas sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionCanvasConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionCanvasConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof CanvasAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
