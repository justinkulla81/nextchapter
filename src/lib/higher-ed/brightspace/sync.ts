// The nightly Brightspace sync for one college (and "Sync now"). Read only: nothing is written to Brightspace. Each run
// trades the saved refresh token for a new pair (saved at once: the old one is spent), then reads the active
// organization-level enrollments in the college's chosen role and brings them in as alumni or students, with the
// Org Defined ID from the college's records system. Someone the roster already holds as an alum stays an alum.
//
// Data use: the held roster fields of the people read (~200 B each; 20k people ~4 MB a night). Reads from Brightspace
// are not database egress. API calls: about 1 per 100 people, plus 4.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { BrightspaceAuthError, BrightspaceError, BrightspaceSession, refreshTokens } from './client'
import { inRole, rosterRecord } from './map'

const MAX_ROWS = 150_000

export type BrightspaceSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

/** A session with a fresh access token. The new refresh token is saved before anything else happens. */
export async function freshSession(c: { id: string; host: string; clientId: string; clientSecret: string; refreshToken: string }): Promise<BrightspaceSession> {
  const app = { clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) }
  let t
  try {
    t = await refreshTokens(app, decryptToken(c.refreshToken))
  } catch (e) {
    // Another run (the nightly sync and Sync now at once) may have spent the token a moment ago: that is not a revoke.
    const now = await prisma.institutionBrightspaceConnection.findUnique({ where: { id: c.id }, select: { refreshToken: true } })
    if (e instanceof BrightspaceAuthError && now?.refreshToken && now.refreshToken !== c.refreshToken) throw new BrightspaceError('Another sync was running. Try again in a few minutes.')
    throw e
  }
  await prisma.institutionBrightspaceConnection.update({ where: { id: c.id }, data: { refreshToken: encryptToken(t.refreshToken) } })
  return new BrightspaceSession(c.host, t.accessToken)
}

export async function syncBrightspace(institutionId: string, opts: { createdBy?: string } = {}): Promise<BrightspaceSyncResult> {
  const result: BrightspaceSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionBrightspaceConnection.findUnique({
    where: { institutionId },
    select: { id: true, host: true, clientId: true, clientSecret: true, refreshToken: true, roleName: true, affiliation: true, status: true, connectedBy: true },
  })
  if (!c || c.status !== 'CONNECTED' || !c.refreshToken) return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = await freshSession({ ...c, refreshToken: c.refreshToken })
    // Version, organization and role are looked up each run, so a Brightspace upgrade or a renamed role is picked up.
    const { version, orgId } = await session.site()
    const roleId = await session.roleId(version, c.roleName)
    const records = new Map<string, Record<string, unknown>>()
    for await (const items of session.enrollments(version, orgId, roleId)) {
      for (const e of items) {
        if (!inRole(e, c.roleName)) continue
        result.read++
        const r = rosterRecord(e, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
      if (result.read > MAX_ROWS) throw new Error(`Brightspace has more than ${MAX_ROWS.toLocaleString('en-US')} people in that role. Ask us to raise the limit.`)
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Brightspace sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionBrightspaceConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionBrightspaceConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof BrightspaceAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
