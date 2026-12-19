// The nightly Raiser's Edge NXT sync for one college (and "Sync now" on Admin > Roster). Three steps, each rerunnable:
//
//   1. Roster in: constituents changed since the last run (all of them the first time), through the same import the
//      roster CSV uses (crm-import.ts), so the plan's member cap, units and email-conflict checks all hold. Joining
//      stays the alum's own step: nobody is linked to a NextChapter account by this.
//   2. Gifts in: gifts changed since the last run, through the same dedupe key the gifts CSV uses.
//   3. Write back (only when the college turned it on): the rows of the CRM updates export, which already carry only
//      what each alum agreed to share. A career-update note when the shared employer or title changed, and the
//      college's chosen solicit code while an alum is in transition (removed again when the flag clears; only the code
//      record this sync added is ever removed).
//
// Data use: reads from Blackbaud are not database egress. Writes are one row per changed member. Step 3 reads the
// updates export once per run, one narrow row per alum with a CRM id (~300 B; 11k alumni is ~3 MB a night).

import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { parseRosterRecords, type RowError } from '../crm-csv'
import { importRosterRows } from '../crm-import'
import { updatesExportRows } from '../views'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { BlackbaudAuthError, refreshTokens, sky, skyAll } from './client'
import { careerHash, careerNote, giftRow, rosterRecord, type SkyConstituent, type SkyConstituentCode, type SkyEducation, type SkyGift } from './map'
import { readSettings } from './settings'

/** Bounds one run. Reads go in date-modified order, so a first sync of a large database carries on from where it stopped the next night. */
const MAX_ROWS = 20_000
const PAGE = 5000
const MAX_WRITES = 500

export type SyncResult = {
  roster?: { imported: number; updated: number; skipped: number; errors: number; truncated: boolean }
  gifts?: { imported: number; skipped: number; truncated: boolean }
  push?: { notes: number; solicitAdded: number; solicitRemoved: number; failed: number; capped: boolean }
  error?: string
}

type Connection = Prisma.InstitutionCrmConnectionGetPayload<{ select: typeof CONNECTION_SELECT }>
const CONNECTION_SELECT = {
  id: true,
  institutionId: true,
  accessToken: true,
  refreshToken: true,
  accessExpiresAt: true,
  settings: true,
  status: true,
  rosterSyncedThrough: true,
  giftsSyncedThrough: true,
  connectedBy: true,
} as const

/** A fresh access token, refreshing it (and saving the new pair) when it has under five minutes left. */
export async function accessTokenFor(c: Pick<Connection, 'id' | 'accessToken' | 'refreshToken' | 'accessExpiresAt'>, now = new Date()): Promise<string> {
  if (c.accessExpiresAt.getTime() - now.getTime() > 5 * 60_000) return decryptToken(c.accessToken)
  const t = await refreshTokens(decryptToken(c.refreshToken))
  await prisma.institutionCrmConnection.update({
    where: { id: c.id },
    data: {
      accessToken: encryptToken(t.accessToken),
      refreshToken: encryptToken(t.refreshToken),
      accessExpiresAt: t.accessExpiresAt,
      ...(t.refreshExpiresAt ? { refreshExpiresAt: t.refreshExpiresAt } : {}),
    },
  })
  return t.accessToken
}

// Always filtered by last_modified, which makes SKY API page in date-modified order (with a sort token): a run that stops
// at MAX_ROWS sets its watermark to the last record it finished, and the next run carries on from there.
const since = (d: Date | null) => `&last_modified=${encodeURIComponent((d ?? new Date('1900-01-01T00:00:00Z')).toISOString())}`

/** Where the next run starts: now when the read finished, else the newest date_modified it got through. */
function watermark(read: { rows: { date_modified?: string | null }[]; truncated: boolean }, startedAt: Date): Date | null {
  if (!read.truncated) return startedAt
  const last = read.rows.reduce<string | null>((m, r) => (r.date_modified && (!m || r.date_modified > m) ? r.date_modified : m), null)
  const d = last ? new Date(last) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

async function syncRoster(token: string, c: Connection, startedAt: Date, createdBy: string): Promise<NonNullable<SyncResult['roster']>> {
  // Deceased and inactive people are read too, so a death recorded in Raiser's Edge stops all email to them here.
  const people = await skyAll<SkyConstituent>(token, `/constituent/v1/constituents?limit=${PAGE}&include_inactive=true&include_deceased=true${since(c.rosterSyncedThrough)}`, MAX_ROWS)
  // Codes say who is an alum, a student or a parent; educations hold class year, degree and major. Each is one bulk
  // read of the whole table (a few calls at 5,000 a page), kept only for the people just read.
  const wanted = new Set(people.rows.map((p) => p.id))
  const empty = { rows: [], truncated: false }
  const [codes, educations] = people.rows.length
    ? await Promise.all([
        skyAll<SkyConstituentCode>(token, `/constituent/v1/constituents/constituentcodes?limit=${PAGE}`, MAX_ROWS * 4),
        skyAll<SkyEducation>(token, `/constituent/v1/educations?limit=${PAGE}`, MAX_ROWS * 4),
      ])
    : [empty, empty]
  const group = <T extends { constituent_id: string }>(rows: T[]) => {
    const by = new Map<string, T[]>()
    for (const r of rows) if (wanted.has(r.constituent_id)) by.set(r.constituent_id, [...(by.get(r.constituent_id) ?? []), r])
    return by
  }
  const codesBy = group(codes.rows)
  const edsBy = group(educations.rows)

  const records: Record<string, unknown>[] = []
  const systemIds: { externalId: string; systemId: string }[] = []
  const gone: string[] = []
  for (const p of people.rows) {
    const r = rosterRecord(p, codesBy.get(p.id) ?? [], edsBy.get(p.id) ?? [])
    if ('skip' in r) {
      if (r.skip === 'deceased' || r.skip === 'inactive') gone.push(p.lookup_id?.trim() || p.id)
      continue
    }
    records.push(r.record)
    systemIds.push({ externalId: String(r.record.external_id), systemId: p.id })
  }
  const parsed = parseRosterRecords(records, startedAt)
  const result = await importRosterRows({ institutionId: c.institutionId, rows: parsed.rows, errors: parsed.errors, fileName: 'Raiser’s Edge sync', createdBy })
  await saveSystemIds(c.institutionId, systemIds)
  if (gone.length) await prisma.institutionMember.updateMany({ where: { institutionId: c.institutionId, externalId: { in: gone }, doNotContact: false }, data: { doNotContact: true } })
  const next = watermark(people, startedAt)
  if (next && !result.fileError) await prisma.institutionCrmConnection.update({ where: { id: c.id }, data: { rosterSyncedThrough: next } })
  return { imported: result.imported, updated: result.updated, skipped: people.rows.length - records.length + result.skipped, errors: result.errors.length, truncated: people.truncated }
}

/** The system record id each roster member has in Raiser's Edge, for writing back. One statement per 1,000 people. */
async function saveSystemIds(institutionId: string, pairs: { externalId: string; systemId: string }[]) {
  for (let i = 0; i < pairs.length; i += 1000) {
    const chunk = pairs.slice(i, i + 1000)
    await prisma.$executeRaw`
      update public."InstitutionMember" m set "crmSystemId" = v.sys
      from (select unnest(${chunk.map((p) => p.externalId)}::text[]) as ext, unnest(${chunk.map((p) => p.systemId)}::text[]) as sys) v
      where m."institutionId" = ${institutionId} and m."externalId" = v.ext and m."crmSystemId" is distinct from v.sys`
  }
}

async function syncGifts(token: string, c: Connection, startedAt: Date): Promise<NonNullable<SyncResult['gifts']>> {
  const gifts = await skyAll<SkyGift>(token, `/gift/v1/gifts?limit=${PAGE}${since(c.giftsSyncedThrough)}`, MAX_ROWS)
  if (!gifts.rows.length) {
    await prisma.institutionCrmConnection.update({ where: { id: c.id }, data: { giftsSyncedThrough: startedAt } })
    return { imported: 0, skipped: 0, truncated: false }
  }
  const [funds, appeals] = await Promise.all([
    skyAll<{ id: string; description?: string }>(token, `/fundraising/v1/funds?limit=${PAGE}`, 20_000),
    skyAll<{ id: string; description?: string }>(token, `/fundraising/v1/appeals?limit=${PAGE}`, 20_000),
  ])
  const names = (rows: { id: string; description?: string }[]) => new Map(rows.filter((r) => r.description).map((r) => [String(r.id), r.description!]))
  // Only gifts from people on the roster count; the member list is narrow (id, two ids) and bounded to those givers.
  const givers = [...new Set(gifts.rows.map((g) => g.constituent_id).filter((x): x is string => !!x))]
  const members: { id: string; externalId: string | null; crmSystemId: string | null }[] = []
  for (let i = 0; i < givers.length; i += 5000) {
    members.push(...(await prisma.institutionMember.findMany({ where: { institutionId: c.institutionId, crmSystemId: { in: givers.slice(i, i + 5000) } }, select: { id: true, externalId: true, crmSystemId: true } })))
  }
  const externalBySystem = new Map(members.filter((m) => m.externalId && m.crmSystemId).map((m) => [m.crmSystemId!, m.externalId!]))
  const memberByExternal = new Map(members.map((m) => [m.externalId, m.id]))
  const rows = gifts.rows.map((g) => giftRow(g, externalBySystem, names(funds.rows), names(appeals.rows))).filter((r): r is NonNullable<typeof r> => !!r)

  const run = await prisma.crmExchangeRun.create({ data: { institutionId: c.institutionId, direction: 'IMPORT_GIFTS', fileName: 'Raiser’s Edge sync', createdBy: c.connectedBy }, select: { id: true } })
  const created = rows.length
    ? await prisma.institutionGift.createMany({
        data: rows.map((r) => ({ institutionId: c.institutionId, memberId: memberByExternal.get(r.externalId) ?? null, externalConstituentId: r.externalId, amountCents: r.amountCents, giftDate: r.giftDate, fund: r.fund, appeal: r.appeal, dedupeKey: r.dedupeKey, importRunId: run.id })),
        skipDuplicates: true,
      })
    : { count: 0 }
  await prisma.crmExchangeRun.update({ where: { id: run.id }, data: { rowCount: gifts.rows.length, errorCount: 0, status: 'SUCCEEDED', completedAt: new Date() } })
  const next = watermark(gifts, startedAt)
  if (next) await prisma.institutionCrmConnection.update({ where: { id: c.id }, data: { giftsSyncedThrough: next } })
  return { imported: created.count, skipped: gifts.rows.length - created.count, truncated: gifts.truncated }
}

/** The CRM updates export as a staff member with Development rights would download it: the same consent rules apply. */
async function exportContext(institutionId: string): Promise<Parameters<typeof updatesExportRows>[0]> {
  const institution = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId } })
  return { institution, tokens: new Set(['INSTITUTION_ADMIN']), units: null, staffUsers: [], mode: 'own', userId: 'blackbaud-sync', email: null } as unknown as Parameters<typeof updatesExportRows>[0]
}

async function pushUpdates(token: string, c: Connection): Promise<NonNullable<SyncResult['push']>> {
  const s = readSettings(c.settings)
  const out = { notes: 0, solicitAdded: 0, solicitRemoved: 0, failed: 0, capped: false }
  if (!s.pushOn || !s.noteType) return out
  const rows = await updatesExportRows(await exportContext(c.institutionId))
  const ids = await prisma.institutionMember.findMany({
    where: { institutionId: c.institutionId, externalId: { in: rows.map((r) => r.external_id).filter((x): x is string => !!x) }, crmSystemId: { not: null } },
    select: { id: true, externalId: true, crmSystemId: true },
  })
  const byExternal = new Map(ids.map((m) => [m.externalId, m]))
  const state = new Map((await prisma.institutionCrmPush.findMany({ where: { connectionId: c.id }, select: { memberId: true, careerHash: true, solicitCodeId: true } })).map((p) => [p.memberId, p]))
  let writes = 0
  for (const r of rows) {
    const m = r.external_id ? byExternal.get(r.external_id) : undefined
    if (!m?.crmSystemId) continue
    const prev = state.get(m.id)
    const hash = careerHash(r)
    const wantCode = !!s.solicitCode && r.do_not_solicit
    const noteDue = !!hash && hash !== prev?.careerHash
    const addCode = wantCode && !prev?.solicitCodeId
    const removeCode = !wantCode && !!prev?.solicitCodeId
    if (!noteDue && !addCode && !removeCode) continue
    if (writes >= MAX_WRITES) {
      out.capped = true
      break
    }
    const next = { careerHash: prev?.careerHash ?? null, solicitCodeId: prev?.solicitCodeId ?? null }
    try {
      if (noteDue) {
        const n = careerNote(r)
        await sky(token, '/constituent/v1/notes', { method: 'POST', body: { constituent_id: m.crmSystemId, type: s.noteType, summary: n.summary, text: n.text, date: n.date } })
        next.careerHash = hash
        out.notes++
        writes++
      }
      if (addCode) {
        const res = await sky<{ id?: string }>(token, '/commpref/v1/constituentsolicitcodes', { method: 'POST', body: { constituent_id: m.crmSystemId, solicit_code: s.solicitCode, start_date: new Date().toISOString() } })
        next.solicitCodeId = res?.id ? String(res.id) : null
        if (next.solicitCodeId) out.solicitAdded++
        writes++
      }
      if (removeCode) {
        await sky(token, `/commpref/v1/constituentsolicitcodes/${encodeURIComponent(prev!.solicitCodeId!)}`, { method: 'DELETE' }).catch((e) => {
          // Someone already removed it in Raiser's Edge: nothing left to undo.
          if (!(e instanceof Error && 'status' in e && (e as { status: number }).status === 404)) throw e
        })
        next.solicitCodeId = null
        out.solicitRemoved++
        writes++
      }
    } catch (e) {
      if (e instanceof BlackbaudAuthError) throw e
      out.failed++
    }
    await prisma.institutionCrmPush.upsert({ where: { connectionId_memberId: { connectionId: c.id, memberId: m.id } }, create: { connectionId: c.id, memberId: m.id, ...next }, update: next })
  }
  return out
}

/** One college's sync. Never throws: a failure is saved on the connection and shown on Admin > Roster. */
export async function syncInstitution(institutionId: string, opts: { startedAt?: Date; createdBy?: string } = {}): Promise<SyncResult> {
  const startedAt = opts.startedAt ?? new Date()
  const c = await prisma.institutionCrmConnection.findUnique({ where: { institutionId }, select: CONNECTION_SELECT })
  if (!c || c.status !== 'CONNECTED') return { error: 'Not connected.' }
  // The CRM exchange is a paid-plan feature (entitlements.ts); a college that moved to the free plan keeps its
  // connection but nothing moves until it is back.
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { error: 'The CRM exchange is not on this plan.' }
  const s = readSettings(c.settings)
  const result: SyncResult = {}
  try {
    const token = await accessTokenFor(c, startedAt)
    if (s.importRoster) result.roster = await syncRoster(token, c, startedAt, opts.createdBy ?? c.connectedBy)
    if (s.importGifts) result.gifts = await syncGifts(token, c, startedAt)
    result.push = await pushUpdates(token, c)
    await prisma.institutionCrmConnection.update({ where: { id: c.id }, data: { lastSyncAt: startedAt, lastError: null } })
  } catch (e) {
    const auth = e instanceof BlackbaudAuthError
    result.error = auth ? 'Raiser’s Edge needs to be reconnected: the connection was turned off or ran out.' : e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionCrmConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(auth ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}

/** The note types and solicit codes the college's Raiser's Edge offers, for the settings form. */
export async function codeTables(institutionId: string): Promise<{ noteTypes: string[]; solicitCodes: string[] } | { error: string }> {
  const c = await prisma.institutionCrmConnection.findUnique({ where: { institutionId }, select: CONNECTION_SELECT })
  if (!c || c.status !== 'CONNECTED') return { error: 'Not connected.' }
  try {
    const token = await accessTokenFor(c)
    const list = async (path: string) => {
      const r = await sky<unknown>(token, path)
      const arr = Array.isArray(r) ? r : Array.isArray((r as { value?: unknown })?.value) ? (r as { value: unknown[] }).value : []
      return arr.map((x) => (typeof x === 'string' ? x : String((x as { description?: string; name?: string })?.description ?? (x as { name?: string })?.name ?? ''))).filter(Boolean)
    }
    const [noteTypes, solicitCodes] = await Promise.all([list('/constituent/v1/notetypes'), list('/commpref/v1/solicitcodes')])
    return { noteTypes, solicitCodes }
  } catch (e) {
    return { error: e instanceof BlackbaudAuthError ? 'Reconnect Raiser’s Edge to load its note types.' : 'Could not load Raiser’s Edge note types. Try again.' }
  }
}

export type { RowError }
