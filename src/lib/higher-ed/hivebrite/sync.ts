// The nightly Hivebrite sync for one college (and "Sync now"). Read only: nothing is written to Hivebrite.
// Each run reads full profiles, 30 a page and at most about 65 calls a minute, for up to ~4 minutes (~7,500 people),
// and brings them in as alumni or students (as the college set), with external_id as the student ID. A large
// community's first pass therefore runs across several nights, saving its page between runs; once a pass completes,
// later passes read only the profiles updated since it began. Deceased members are marked do-not-contact; a member's
// own do-not-contact carries over. Someone the roster already holds as an alum stays an alum.
//
// Data use: the held roster fields of the people read (~200 B each; 7,500 people ~1.5 MB a run, then a few KB a night
// once caught up). Reads from Hivebrite are not database egress.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { importRecordsIntoRoster } from '../roster-sync'
import { HivebriteAuthError, HivebriteSession } from './client'
import { PER_PAGE, isZone, passStart, rosterRecord } from './map'

const BUDGET_MS = 230_000
const MAX_PAGES = 5_000

export type HivebriteSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; done: boolean; total: number | null; error?: string }

export async function syncHivebrite(institutionId: string, opts: { createdBy?: string; budgetMs?: number } = {}): Promise<HivebriteSyncResult> {
  const result: HivebriteSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {}, done: false, total: null }
  const c = await prisma.institutionHivebriteConnection.findUnique({
    where: { institutionId },
    select: { id: true, zone: true, clientId: true, clientSecret: true, affiliation: true, status: true, connectedBy: true, cursorPage: true, cursorSince: true, syncedThrough: true, passStartedAt: true },
  })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  if (!isZone(c.zone)) return { ...result, error: 'The saved region is not one Hivebrite has. Reconnect.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  const now = new Date()
  const start = passStart(c)
  const passStartedAt = start.startedNew ? now : (c.passStartedAt ?? now)
  const deadline = Date.now() + (opts.budgetMs ?? BUDGET_MS)
  const records = new Map<string, Record<string, unknown>>()
  const gone: string[] = []
  let page = start.page
  let imported = false
  try {
    const session = new HivebriteSession({ zone: c.zone, clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) })
    for (;;) {
      const r = await session.page(page, start.since)
      if (r.total !== null) result.total = r.total
      result.read += r.users.length
      for (const u of r.users) {
        const x = rosterRecord(u, affiliation)
        if ('skip' in x) {
          result.skipped[x.skip] = (result.skipped[x.skip] ?? 0) + 1
          if (x.skip === 'deceased' && x.externalId) gone.push(x.externalId)
        } else if (!records.has(String(x.record.external_id))) records.set(String(x.record.external_id), x.record)
      }
      page++
      if (r.users.length < PER_PAGE) {
        result.done = true
        break
      }
      if (Date.now() > deadline || page > MAX_PAGES) break
    }
    Object.assign(result, await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'Hivebrite sync', createdBy: opts.createdBy ?? c.connectedBy }))
    imported = true
    await prisma.institutionHivebriteConnection.update({
      where: { id: c.id },
      data: result.done
        ? { lastSyncAt: new Date(), lastError: null, syncedThrough: passStartedAt, cursorPage: null, cursorSince: null, passStartedAt: null }
        : { lastSyncAt: new Date(), lastError: null, cursorPage: page, cursorSince: start.since, passStartedAt },
    })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    // Keep the pages already read, when they could be brought in: the next run starts where this one stopped.
    let resumeAt = start.page
    if (page > start.page && !imported) {
      const saved = await importRecordsIntoRoster({ institutionId, records: [...records.values()], gone, fileName: 'Hivebrite sync', createdBy: opts.createdBy ?? c.connectedBy }).catch(() => null)
      if (saved) {
        Object.assign(result, saved)
        resumeAt = page
      }
    } else if (imported) resumeAt = result.done ? start.page : page
    await prisma.institutionHivebriteConnection.update({
      where: { id: c.id },
      data: { lastError: result.error, cursorPage: resumeAt, cursorSince: start.since, passStartedAt, ...(e instanceof HivebriteAuthError ? { status: 'NEEDS_RECONNECT' } : {}) },
    })
  }
  return result
}
