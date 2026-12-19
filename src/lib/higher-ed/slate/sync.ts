// The nightly Slate sync for one college (and "Sync now" on Admin > Roster). Three steps, each rerunnable:
//
//   1. Roster in: the roster query's rows, named like the roster file's columns. Slate has no "changed since" on a
//      query, so every row comes back each night; rows that match what the roster already holds are dropped here, and
//      only the rest go through the same import the roster CSV uses (crm-import.ts: cap, units, email conflicts).
//      Joining stays the alum's own step.
//   2. Gifts in (Slate for Advancement, optional): the gifts query through the gifts file's dedupe key, so the same
//      gift read every night is added once.
//   3. Write back (only when the college turned it on): rows of the CRM updates export, which carry only what each alum
//      agreed to share, posted to the college's source format in batches. Only rows that changed since the last send.
//      Never the transition itself: do-not-solicit only, as the Raiser's Edge connector does.
//
// Data use per college a night: the held roster fields for the people the query returned (~200 B a person; 20k alumni
// ~4 MB), the members matched to gifts (~60 B each), and the updates export (~300 B an alum). Under 0.1 GB a day for
// dozens of colleges. Reads from Slate are not database egress.

import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { parseGiftRecords, parseRosterRecords } from '../crm-csv'
import { importGiftRows, importRosterRows } from '../crm-import'
import { updatesExportRows } from '../views'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { runQuery, SlateAuthError, uploadRows, type SlateLogin } from './client'
import { GIFT_REQUIRED, isoDay, missingColumns, pushRow, ROSTER_REQUIRED, rowHash, sameAsHeld, type HeldMember, type PushRow } from './map'
import { readSettings } from './settings'

const MAX_QUERY_ROWS = 150_000
const BATCH = 2000
const MAX_POSTS = 10 // Slate takes 50 posts per 5 minutes; 20,000 rows a night is plenty

export type SlateSyncResult = {
  roster?: { read: number; unchanged: number; imported: number; updated: number; errors: number }
  gifts?: { read: number; imported: number; errors: number }
  push?: { sent: number; capped: boolean }
  error?: string
}

const CONNECTION_SELECT = { id: true, institutionId: true, rosterUrl: true, giftsUrl: true, importUrl: true, username: true, password: true, settings: true, status: true, connectedBy: true } as const
type Connection = Prisma.InstitutionSlateConnectionGetPayload<{ select: typeof CONNECTION_SELECT }>

const loginOf = (c: Pick<Connection, 'username' | 'password'>): SlateLogin => ({ username: decryptToken(c.username), password: decryptToken(c.password) })

function capRows(rows: Record<string, unknown>[], what: string) {
  if (rows.length > MAX_QUERY_ROWS) throw new Error(`The ${what} query returns ${rows.length.toLocaleString('en-US')} rows; ${MAX_QUERY_ROWS.toLocaleString('en-US')} is the most a sync reads. Narrow it in Slate.`)
}

async function heldMembers(institutionId: string, externalIds: string[], emails: string[]): Promise<Map<string, HeldMember>> {
  const select = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const
  const out = new Map<string, HeldMember>()
  for (let i = 0; i < externalIds.length; i += 5000) {
    const rows = await prisma.institutionMember.findMany({ where: { institutionId, OR: [{ externalId: { in: externalIds.slice(i, i + 5000) } }, { email: { in: emails.slice(i, i + 5000) } }] }, select })
    for (const m of rows) {
      if (m.externalId) out.set(`id:${m.externalId}`, m)
      out.set(`email:${m.email.toLowerCase()}`, m)
    }
  }
  return out
}

async function syncRoster(c: Connection, login: SlateLogin, startedAt: Date, createdBy: string): Promise<NonNullable<SlateSyncResult['roster']>> {
  const records = await runQuery(decryptToken(c.rosterUrl), login)
  capRows(records, 'roster')
  const missing = missingColumns(records, ROSTER_REQUIRED)
  if (missing.length) throw new Error(`The roster query is missing column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. Name the query’s exports like the roster file.`)
  const parsed = parseRosterRecords(records, startedAt)
  const held = await heldMembers(c.institutionId, parsed.rows.map((r) => r.externalId), parsed.rows.map((r) => r.email))
  const changed = parsed.rows.filter((r) => !sameAsHeld(r, held.get(`id:${r.externalId}`) ?? held.get(`email:${r.email}`)))
  const unchanged = parsed.rows.length - changed.length
  if (!changed.length && !parsed.errors.length) return { read: records.length, unchanged, imported: 0, updated: 0, errors: 0 }
  const result = await importRosterRows({ institutionId: c.institutionId, rows: changed, errors: parsed.errors, fileName: 'Slate sync', createdBy })
  if (result.fileError) throw new Error(result.fileError)
  return { read: records.length, unchanged, imported: result.imported, updated: result.updated, errors: result.errors.length }
}

async function syncGifts(c: Connection, login: SlateLogin, createdBy: string): Promise<NonNullable<SlateSyncResult['gifts']>> {
  const records = await runQuery(decryptToken(c.giftsUrl!), login)
  capRows(records, 'gifts')
  const missing = missingColumns(records, GIFT_REQUIRED)
  if (missing.length) throw new Error(`The gifts query is missing column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. Name the query’s exports like the gifts file.`)
  const parsed = parseGiftRecords(records.map((r) => ({ ...r, gift_date: isoDay(r.gift_date) })))
  const result = await importGiftRows({ institutionId: c.institutionId, rows: parsed.rows, errors: parsed.errors, fileName: 'Slate sync', createdBy })
  return { read: records.length, imported: result.imported, errors: parsed.errors.length }
}

/** The CRM updates export as a staff member with Development rights would download it: the same consent rules apply. */
async function exportContext(institutionId: string): Promise<Parameters<typeof updatesExportRows>[0]> {
  const institution = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId } })
  return { institution, tokens: new Set(['INSTITUTION_ADMIN']), units: null, staffUsers: [], mode: 'own', userId: 'slate-sync', email: null } as unknown as Parameters<typeof updatesExportRows>[0]
}

async function pushUpdates(c: Connection, login: SlateLogin, now: Date): Promise<NonNullable<SlateSyncResult['push']>> {
  const out = { sent: 0, capped: false }
  const rows = await updatesExportRows(await exportContext(c.institutionId))
  const members = await prisma.institutionMember.findMany({
    where: { institutionId: c.institutionId, externalId: { in: rows.map((r) => r.external_id).filter((x): x is string => !!x) } },
    select: { id: true, externalId: true },
  })
  const memberOf = new Map(members.map((m) => [m.externalId, m.id]))
  const sent = new Map((await prisma.institutionSlatePush.findMany({ where: { connectionId: c.id }, select: { memberId: true, rowHash: true } })).map((p) => [p.memberId, p.rowHash]))
  const due: { memberId: string; hash: string; row: PushRow }[] = []
  for (const r of rows) {
    const memberId = r.external_id ? memberOf.get(r.external_id) : undefined
    if (!memberId) continue
    const hash = rowHash(r)
    const prev = sent.get(memberId)
    if (prev === hash) continue
    // Never sent and nothing to say: skip. Sent before and now empty: send the cleared row so Slate catches up.
    const row = pushRow(r, now) ?? (prev ? { external_id: r.external_id!, email: r.email, employer: '', title: '', start_date: '', do_not_solicit: 'N', updated: now.toISOString().slice(0, 10) } : null)
    if (row) due.push({ memberId, hash, row })
  }
  for (let i = 0; i < due.length; i += BATCH) {
    if (i / BATCH >= MAX_POSTS) {
      out.capped = true
      break
    }
    const batch = due.slice(i, i + BATCH)
    await uploadRows(decryptToken(c.importUrl!), login, batch.map((d) => d.row))
    await prisma.$executeRaw`
      insert into public."InstitutionSlatePush" ("id", "connectionId", "memberId", "rowHash", "updatedAt")
      select gen_random_uuid()::text, ${c.id}, v.m, v.h, now()
      from (select unnest(${batch.map((d) => d.memberId)}::text[]) as m, unnest(${batch.map((d) => d.hash)}::text[]) as h) v
      on conflict ("connectionId", "memberId") do update set "rowHash" = excluded."rowHash", "updatedAt" = now()`
    out.sent += batch.length
  }
  return out
}

/** One college's sync. Never throws: a failure is saved on the connection and shown on Admin > Roster. */
export async function syncSlate(institutionId: string, opts: { startedAt?: Date; createdBy?: string } = {}): Promise<SlateSyncResult> {
  const startedAt = opts.startedAt ?? new Date()
  const c = await prisma.institutionSlateConnection.findUnique({ where: { institutionId }, select: CONNECTION_SELECT })
  if (!c || c.status !== 'CONNECTED') return { error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { error: 'The CRM exchange is not on this plan.' }
  const s = readSettings(c.settings)
  const result: SlateSyncResult = {}
  const createdBy = opts.createdBy ?? c.connectedBy
  try {
    const login = loginOf(c)
    if (s.importRoster) result.roster = await syncRoster(c, login, startedAt, createdBy)
    if (s.importGifts && c.giftsUrl) result.gifts = await syncGifts(c, login, createdBy)
    if (s.pushOn && c.importUrl) result.push = await pushUpdates(c, login, startedAt)
    await prisma.institutionSlateConnection.update({ where: { id: c.id }, data: { lastSyncAt: startedAt, lastError: null } })
  } catch (e) {
    const auth = e instanceof SlateAuthError
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionSlateConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(auth ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}

/** Checks a roster (or gifts) query before it is saved: the login works and the columns are there. */
export async function testQuery(url: string, login: SlateLogin, kind: 'roster' | 'gifts'): Promise<{ rows: number } | { error: string }> {
  try {
    const rows = await runQuery(url, login)
    const missing = missingColumns(rows, kind === 'roster' ? ROSTER_REQUIRED : GIFT_REQUIRED)
    if (missing.length) return { error: `The ${kind} query is missing column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. In Slate, name the query’s exports exactly like that.` }
    return { rows: rows.length }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Slate could not be reached.' }
  }
}
