// The nightly Google Workspace group sync for one college (and "Sync now"). Read only: nothing is written to Google.
// Each run reads the group's people (nested groups expanded, 200 a page), then the domain's users 500 a page until
// every member is matched, and brings them in as alumni or students with the organization external ID as the student
// ID. Suspended and archived accounts are left out, as are members from outside the domain (no directory record, so no
// name). Someone the roster already holds as an alum stays an alum.
//
// Data use: the held roster fields of the group's people (~200 B each; 20k people ~4 MB a night). Reads from Google are
// not database egress. API calls: 1 per 200 members plus up to 1 per 500 domain accounts.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { GoogleDirectorySession, GoogleGroupsAuthError } from './client'
import { parseServiceKey, rosterRecord } from './map'

const MAX_ROWS = 150_000
const BUDGET_MS = 230_000

export type GoogleGroupsSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncGoogleGroup(institutionId: string, opts: { createdBy?: string } = {}): Promise<GoogleGroupsSyncResult> {
  const result: GoogleGroupsSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionGoogleGroupConnection.findUnique({ where: { institutionId }, select: { id: true, serviceKey: true, adminEmail: true, groupKey: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const key = parseServiceKey(decryptToken(c.serviceKey))
    if ('error' in key) throw new GoogleGroupsAuthError(key.error)
    const session = new GoogleDirectorySession(key, c.adminEmail)
    const members = await session.members(c.groupKey)
    result.read = members.length
    if (members.length > MAX_ROWS) throw new Error(`The group has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller group.`)
    const users = await session.users(new Set(members.map((m) => m.id).filter((x): x is string => !!x)), Date.now() + BUDGET_MS)
    const records = new Map<string, Record<string, unknown>>()
    for (const m of members) {
      const r = rosterRecord(m, m.id ? users.get(m.id) : undefined, affiliation)
      if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
      else {
        const id = String(r.record.external_id)
        if (!records.has(id)) records.set(id, r.record)
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Google Workspace sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionGoogleGroupConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionGoogleGroupConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof GoogleGroupsAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
