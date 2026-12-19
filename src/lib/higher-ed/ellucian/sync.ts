// The nightly Ellucian sync for one college (and "Sync now"), through Ethos Integration. Read only: nothing is written
// to Banner or Colleague.
//
//   1. People: the alumni (Colleague: persons with the alumni role; Banner: the college's person filter, a population
//      it builds), then current students if the college asked for them. Each person's college ID (Banner ID or
//      Colleague ID) is the roster's external id; deceased and confidential (FERPA) people are left out, and marked
//      do-not-contact if the roster already holds them. Rows that match the roster are dropped; the rest go through the
//      roster import once at the end of the run (cap, units, email conflicts), and each member's Ethos GUID is saved.
//   2. Degrees: student-academic-credentials, for class year, degree and major (and an awarded degree makes a student
//      an alum). Matched on the saved GUID.
//   3. Gifts (when the college turns it on): Ethos contributions, the advancement data model that Colleague Advancement
//      serves, as gifts through the same import as the gifts file (dedupe key, so a gift read again is added once).
//      Pledges and gifts from organizations are left out. Matched to members on the saved GUID. An Ethos tenant that
//      doesn't serve contributions is noted on the connection and the pass carries on without them.
//
// Ethos has no "changed since" on these resources, so each night reads the whole population, 500 rows a page, until
// its time runs out; the cursor says where the next run carries on. A small college finishes a pass in one night.
//
// Data use: per page, the held roster fields of those 500 people (~200 B each, ~100 KB); a 100k-person pass is ~20 MB,
// plus one bounded update per 1,000 degrees. Reads from Ethos are not database egress.

import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { giftDedupeKey, parseRosterRecords, type GiftRow, type RosterRow } from '../crm-csv'
import { importGiftRows, importRosterRows } from '../crm-import'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { sameAsHeld, type HeldMember } from '../roster-diff'
import { EthosAuthError, EthosError, EthosSession, isRegion, type Region } from './client'
import { contributionGift, degreeFacts, latestByPerson, personRecord, type DegreeFacts, type EthosContribution, type EthosLookup, type EthosPerson, type EthosStudentCredential, type System } from './map'
import { readCursor, readSettings, type Cursor } from './settings'

// Changed roster rows one run hands to the import (~10 ms a row: two statements each). A first sync of a large college
// fills in over several nights; after that, most rows are unchanged and a run reads far more.
const MAX_IMPORT = 8000

export type EllucianSyncResult = {
  phase: Cursor['phase']
  read: number
  imported: number
  updated: number
  degrees: number
  gifts: number
  /** Gifts were asked for, but this Ethos tenant doesn't serve contributions to the application. */
  giftsUnavailable?: string
  skipped: Record<string, number>
  passDone: boolean
  error?: string
}

const CONNECTION_SELECT = { id: true, institutionId: true, region: true, system: true, apiKey: true, personFilter: true, settings: true, cursor: true, status: true, connectedBy: true } as const
type Connection = Prisma.InstitutionEllucianConnectionGetPayload<{ select: typeof CONNECTION_SELECT }>

const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

/** Query parameters for one population. */
export function populationParams(system: System, phase: 'persons' | 'students', personFilter: string | null): Record<string, string> {
  if (personFilter) return { personFilter: JSON.stringify({ personFilter }) }
  if (system === 'BANNER') throw new Error('Banner needs a person filter: Ethos can’t list Banner people by role.')
  return { criteria: JSON.stringify({ roles: [{ role: phase === 'students' ? 'student' : 'alumni' }] }) }
}

/** The phases a pass goes through, in order. Students are their own read only on Colleague without a person filter. */
function phases(c: Connection, includeStudents: boolean, includeGifts: boolean): Cursor['phase'][] {
  const people: Cursor['phase'][] = c.system === 'COLLEAGUE' && !c.personFilter && includeStudents ? ['persons', 'students', 'credentials'] : ['persons', 'credentials']
  return includeGifts ? [...people, 'gifts'] : people
}

/** What to do while Ethos serves no gifts: Banner Advancement and Colleague Advancement can both export a gifts file. */
export const GIFTS_FALLBACK = 'Until it does, export gifts from your advancement system and upload them under Gifts on this page.'

/**
 * Whether the connection's Ethos application can read gifts (contributions), checked when the college turns gifts on.
 * Banner Advancement and Colleague Advancement don't serve the advancement model to every tenant.
 */
export async function checkGifts(institutionId: string): Promise<{ total: number | null } | { error: string }> {
  const c = await prisma.institutionEllucianConnection.findUnique({ where: { institutionId }, select: { region: true, apiKey: true } })
  if (!c) return { error: 'Connect Banner or Colleague first.' }
  try {
    const p = await new EthosSession(isRegion(c.region) ? (c.region as Region) : 'US', decryptToken(c.apiKey)).page<EthosContribution>('contributions', { offset: 0, limit: 1 })
    return { total: p.total }
  } catch (e) {
    return { error: `${e instanceof Error ? e.message : 'Ethos could not be reached.'} ${GIFTS_FALLBACK}` }
  }
}

/** Ethos GUID -> roster external id, for the people a page of gifts names. */
async function externalIdsByGuid(institutionId: string, guids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const unique = [...new Set(guids)]
  for (let i = 0; i < unique.length; i += 5000) {
    for (const m of await prisma.institutionMember.findMany({ where: { institutionId, ellucianPersonId: { in: unique.slice(i, i + 5000) } }, select: { ellucianPersonId: true, externalId: true } })) {
      if (m.ellucianPersonId && m.externalId) out.set(m.ellucianPersonId, m.externalId)
    }
  }
  return out
}

async function saveGuids(institutionId: string, pairs: { externalId: string; guid: string }[]) {
  for (let i = 0; i < pairs.length; i += 1000) {
    const chunk = pairs.slice(i, i + 1000)
    await prisma.$executeRaw`
      update public."InstitutionMember" m set "ellucianPersonId" = v.g
      from (select unnest(${chunk.map((p) => p.externalId)}::text[]) as ext, unnest(${chunk.map((p) => p.guid)}::text[]) as g) v
      where m."institutionId" = ${institutionId} and m."externalId" = v.ext and m."ellucianPersonId" is distinct from v.g`
  }
}

/** Class year, degree and major onto members (newer degrees only), and STUDENT -> ALUM once a degree is awarded. */
async function saveDegrees(institutionId: string, facts: DegreeFacts[]): Promise<number> {
  let n = 0
  for (let i = 0; i < facts.length; i += 1000) {
    const chunk = facts.slice(i, i + 1000)
    n += await prisma.$executeRaw`
      update public."InstitutionMember" m set
        "classYear" = coalesce(v.y, m."classYear"), degree = coalesce(v.d, m.degree), major = coalesce(v.mj, m.major),
        affiliation = case when m.affiliation = 'STUDENT' then 'ALUM'::"InstitutionAffiliation" else m.affiliation end
      from (select unnest(${chunk.map((f) => f.guid)}::text[]) as g, unnest(${chunk.map((f) => f.classYear)}::int[]) as y,
                   unnest(${chunk.map((f) => f.degree)}::text[]) as d, unnest(${chunk.map((f) => f.major)}::text[]) as mj) v
      where m."institutionId" = ${institutionId} and m."ellucianPersonId" = v.g
        and (m."classYear" is null or v.y is null or v.y >= m."classYear")
        and (m."classYear" is distinct from coalesce(v.y, m."classYear") or m.degree is distinct from coalesce(v.d, m.degree)
             or m.major is distinct from coalesce(v.mj, m.major) or m.affiliation = 'STUDENT')`
  }
  return n
}

/**
 * Reads until `deadline`, carrying on from the saved cursor. Never throws: a failure is saved on the connection.
 * At most one full pass a run: a run that finishes the degrees stops there.
 */
export async function syncEllucian(institutionId: string, opts: { deadline: number; createdBy?: string }): Promise<EllucianSyncResult> {
  const empty = { read: 0, imported: 0, updated: 0, degrees: 0, gifts: 0, skipped: {}, passDone: false }
  const c = await prisma.institutionEllucianConnection.findUnique({ where: { institutionId }, select: CONNECTION_SELECT })
  if (!c || c.status !== 'CONNECTED') return { phase: 'persons', ...empty, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { phase: 'persons', ...empty, error: 'The CRM exchange is not on this plan.' }

  const s = readSettings(c.settings)
  const order = phases(c, s.includeStudents, s.includeGifts)
  let cursor = readCursor(c.cursor)
  if (!order.includes(cursor.phase)) cursor = { phase: 'persons', offset: 0 }
  const result: EllucianSyncResult = { phase: cursor.phase, ...empty, skipped: {} }
  const system = c.system as System
  const session = new EthosSession(isRegion(c.region) ? (c.region as Region) : 'US', decryptToken(c.apiKey))
  const pending: RosterRow[] = []
  const parseErrors: ReturnType<typeof parseRosterRecords>['errors'] = []
  const guids: { externalId: string; guid: string }[] = []
  const gone: string[] = []
  const heldAll = new Map<string, HeldMember>()
  const facts: DegreeFacts[] = []
  const gifts: GiftRow[] = []
  let lookups: { credentials: Map<string, EthosLookup>; disciplines: Map<string, EthosLookup> } | null = null
  const skip = (why: string) => (result.skipped[why] = (result.skipped[why] ?? 0) + 1)

  try {
    let limit = 500
    while (Date.now() < opts.deadline && pending.length < MAX_IMPORT) {
      if (cursor.phase === 'credentials') {
        lookups ??= {
          credentials: new Map((await session.all<EthosLookup>('academic-credentials')).map((l) => [l.id, l])),
          disciplines: new Map((await session.all<EthosLookup>('academic-disciplines')).map((l) => [l.id, l])),
        }
        const p = await session.page<EthosStudentCredential>('student-academic-credentials', { offset: cursor.offset, limit })
        limit = Math.min(limit, p.maxPage)
        result.read += p.rows.length
        for (const row of p.rows) {
          const f = degreeFacts(row, lookups.credentials, lookups.disciplines)
          if (f) facts.push(f)
        }
        cursor = { phase: 'credentials', offset: cursor.offset + p.rows.length }
        if (p.rows.length < limit || (p.total !== null && cursor.offset >= p.total)) {
          if (order.includes('gifts')) {
            cursor = { phase: 'gifts', offset: 0 }
            limit = 500
            continue
          }
          result.passDone = true
          cursor = { phase: 'persons', offset: 0 }
          break
        }
        continue
      }

      if (cursor.phase === 'gifts') {
        let p: { rows: EthosContribution[]; total: number | null; maxPage: number }
        try {
          p = await session.page<EthosContribution>('contributions', { offset: cursor.offset, limit })
        } catch (e) {
          // Not every Ethos tenant serves the advancement model: note it and finish the pass without gifts.
          if (e instanceof EthosError && (e.status === 403 || e.status === 404)) {
            result.giftsUnavailable = `${e.message} ${GIFTS_FALLBACK}`
            result.passDone = true
            cursor = { phase: 'persons', offset: 0 }
            break
          }
          throw e
        }
        limit = Math.min(limit, p.maxPage)
        result.read += p.rows.length
        const mapped = p.rows.map(contributionGift)
        const ids = await externalIdsByGuid(institutionId, mapped.flatMap((m) => ('gift' in m ? [m.gift.personGuid] : [])))
        for (const m of mapped) {
          if ('skip' in m) {
            skip(`gift_${m.skip}`)
            continue
          }
          const externalId = ids.get(m.gift.personGuid)
          if (!externalId) {
            skip('gift_not_on_roster')
            continue
          }
          const base = { externalId, giftDate: new Date(`${m.gift.giftDate}T00:00:00Z`), amountCents: m.gift.amountCents, fund: m.gift.fund, appeal: m.gift.appeal }
          gifts.push({ ...base, dedupeKey: giftDedupeKey(base) })
        }
        cursor = { phase: 'gifts', offset: cursor.offset + p.rows.length }
        if (p.rows.length < limit || (p.total !== null && cursor.offset >= p.total)) {
          result.passDone = true
          cursor = { phase: 'persons', offset: 0 }
          break
        }
        if (gifts.length >= MAX_IMPORT) break
        continue
      }

      const p = await session.page<EthosPerson>('persons', { offset: cursor.offset, limit, params: populationParams(system, cursor.phase, c.personFilter) })
      limit = Math.min(limit, p.maxPage)
      result.read += p.rows.length
      // What the roster holds for these people, so unchanged rows are not imported again.
      const ids = p.rows.map((x) => x.credentials?.find((k) => k.type === (system === 'BANNER' ? 'bannerId' : 'colleaguePersonId'))?.value?.trim() || x.id)
      const held = ids.length ? await prisma.institutionMember.findMany({ where: { institutionId, externalId: { in: ids } }, select: HELD_SELECT }) : []
      for (const m of held) if (m.externalId) heldAll.set(m.externalId, m)
      const pageRecords: Record<string, unknown>[] = []
      p.rows.forEach((person, i) => {
        const r = personRecord(person, { system, includeStudents: s.includeStudents || cursor.phase === 'students', heldAffiliation: heldAll.get(ids[i])?.affiliation })
        if ('skip' in r) {
          skip(r.skip)
          if (r.skip === 'deceased' || r.skip === 'confidential') gone.push(ids[i])
          return
        }
        pageRecords.push(r.record)
        guids.push({ externalId: String(r.record.external_id), guid: r.guid })
      })
      const parsed = parseRosterRecords(pageRecords, new Date(), cursor.offset + 1)
      parseErrors.push(...parsed.errors)
      for (const row of parsed.rows) {
        if (sameAsHeld(row, heldAll.get(row.externalId))) skip('unchanged')
        else pending.push(row)
      }
      cursor = { phase: cursor.phase, offset: cursor.offset + p.rows.length }
      if (p.rows.length < limit || (p.total !== null && cursor.offset >= p.total)) {
        cursor = { phase: order[order.indexOf(cursor.phase) + 1], offset: 0 }
        limit = 500
      }
    }
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    if (e instanceof EthosAuthError) {
      await prisma.institutionEllucianConnection.update({ where: { id: c.id }, data: { status: 'NEEDS_RECONNECT', lastError: result.error } })
      return result
    }
  }

  // Save what was read before the stop (a failure part-way keeps the pages already read, and the cursor where they end).
  if (pending.length || parseErrors.length) {
    const imp = await importRosterRows({ institutionId, rows: pending, errors: parseErrors, fileName: 'Ellucian sync', createdBy: opts.createdBy ?? c.connectedBy })
    if (imp.fileError) result.error ??= imp.fileError
    result.imported = imp.imported
    result.updated = imp.updated
  }
  if (guids.length) await saveGuids(institutionId, guids)
  if (gone.length) await prisma.institutionMember.updateMany({ where: { institutionId, externalId: { in: gone }, doNotContact: false }, data: { doNotContact: true } })
  if (facts.length) result.degrees = await saveDegrees(institutionId, [...latestByPerson(facts).values()])
  if (gifts.length) {
    const imp = await importGiftRows({ institutionId, rows: gifts, errors: [], fileName: 'Ellucian gifts sync', createdBy: opts.createdBy ?? c.connectedBy })
    result.gifts = imp.imported
  }

  result.phase = cursor.phase
  await prisma.institutionEllucianConnection.update({
    where: { id: c.id },
    data: { cursor: cursor as unknown as Prisma.InputJsonValue, lastSyncAt: new Date(), lastError: result.error ?? (result.giftsUnavailable ? `Gifts: ${result.giftsUnavailable}` : null), ...(result.passDone ? { lastFullSyncAt: new Date() } : {}) },
  })
  return result
}

/** Checks a key before it is saved: it signs in, and the first population page and the degrees can be read. */
export async function testConnection(args: { region: Region; system: System; apiKey: string; personFilter: string | null }): Promise<{ people: number | null } | { error: string }> {
  try {
    const session = new EthosSession(args.region, args.apiKey)
    const p = await session.page<EthosPerson>('persons', { offset: 0, limit: 1, params: populationParams(args.system, 'persons', args.personFilter) })
    await session.page('student-academic-credentials', { offset: 0, limit: 1 })
    return { people: p.total }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Ellucian Ethos could not be reached.' }
  }
}
