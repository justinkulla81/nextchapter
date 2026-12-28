// The nightly Emma sync for one college (and "Sync now"). Read only: nothing is written to Emma.
// Each run reads the chosen group's members (500 a call) and brings them in as alumni or students (as the college
// set), with a student ID field as the student ID when the account has one. Bouncing (error) and deleted members are
// left out; members who opted out carry over as do not contact. Someone the roster already holds as an alum stays an
// alum.
//
// Data use: the held roster fields of the group's people (~200 B each; 20k people ~4 MB a night). Reads from Emma are
// not database egress. API calls: 1 plus 1 per 500 people (20k: ~41 calls; the limit is 180 a minute).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { EmmaAuthError, EmmaSession } from './client'
import { rosterRecord } from './map'

const MAX_ROWS = 150_000

export type EmmaSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

export async function syncEmma(institutionId: string, opts: { createdBy?: string } = {}): Promise<EmmaSyncResult> {
  const result: EmmaSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionEmmaConnection.findUnique({ where: { institutionId }, select: { id: true, accountId: true, publicKey: true, privateKey: true, groupId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new EmmaSession(c.accountId, c.publicKey, decryptToken(c.privateKey))
    const map = await session.fieldMap()
    const records = new Map<string, Record<string, unknown>>()
    for await (const members of session.members(c.groupId)) {
      result.read += members.length
      if (result.read > MAX_ROWS) throw new Error(`The group has more than ${MAX_ROWS.toLocaleString('en-US')} people. Use a smaller group.`)
      for (const m of members) {
        const r = rosterRecord(m, map, affiliation)
        if ('skip' in r) result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
        else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone: [], fileName: 'Emma sync', createdBy: opts.createdBy ?? c.connectedBy }))
    await prisma.institutionEmmaConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionEmmaConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof EmmaAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
