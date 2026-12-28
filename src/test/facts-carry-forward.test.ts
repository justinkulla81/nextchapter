import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { carryForward, canCarryForward, factsSince, FACTS_DELTA_OVERLAP_MS, FACTS_FULL_READ_MS, idsToReplace } from '@/lib/jobs/facts-changes'
import { decodeMarketRows, encodeMarketRows, marketInputs, marketRowCounts, type MarketRow } from '@/lib/market/market-size-stats'
import { aggregateStats, type StatRow } from '@/lib/market/market-size'
import { aggregateCityStats } from '@/lib/market/city-stats'
import { dropJobSocs, foldJobSocRows, rebucket } from '@/lib/jobs/search-breadth-server'
import { decodeOccupations, decodeRawIndustries, encodeOccupations } from '@/lib/jobs/board-snapshot-codec'
import { buildSearchIndex, type FactsRow } from '@/lib/jobs/board-search-index'
import type { JobOccupations } from '@/lib/jobs/search-breadth-server'

const DAY = 86_400_000
const T0 = new Date(Date.UTC(2026, 11, 19, 4, 40))
const T1 = new Date(T0.getTime() + DAY)

describe('carry forward', () => {
  it('replaces changed ids and fresh ids, keeps the rest, applies keep', () => {
    const base = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }, { id: 'd', v: 1 }]
    const out = carryForward(base, new Set(['b', 'x']), [{ id: 'b', v: 2 }, { id: 'c', v: 2 }], (r) => r.id !== 'd')
    expect(out).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 2 }])
    expect([...idsToReplace(new Set(['a']), [{ id: 'b' }])].sort()).toEqual(['a', 'b'])
  })

  it('reads from before the base, and reads whole after a week', () => {
    expect(factsSince(T0.getTime()).getTime()).toBe(T0.getTime() - FACTS_DELTA_OVERLAP_MS)
    expect(canCarryForward(T0.getTime(), T0.getTime() + FACTS_FULL_READ_MS - 1)).toBe(true)
    expect(canCarryForward(T0.getTime(), T0.getTime() + FACTS_FULL_READ_MS)).toBe(false)
  })
})

// ── Market size ──────────────────────────────────────────────────────────────

function mrow(id: string, over: Partial<MarketRow> = {}): MarketRow {
  return {
    id,
    title: 'Senior Financial Analyst',
    targetFunction: null,
    subFunction: null,
    level: 'SENIOR',
    industry: 'financial_services',
    location: 'Austin, TX',
    locationCity: 'Austin',
    locationState: 'TX',
    workArrangement: 'onsite',
    employmentType: 'full_time',
    postedAt: null,
    createdAt: new Date(T0.getTime() - 3 * DAY),
    archivedAt: null,
    closeReason: null,
    ...over,
  }
}

const sortStats = (rows: StatRow[]) => [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))

/** What the SQL returns at `now`: every row that can count. */
const fullRead = (table: Map<string, MarketRow>, now: Date) => [...table.values()].filter((r) => marketRowCounts(r, now))

describe('market-size rows carried forward', () => {
  it('give exactly the counts of a whole read the next night', () => {
    const table = new Map<string, MarketRow>()
    const titles = ['Senior Financial Analyst', 'Marketing Manager', 'Software Engineer', 'HR Business Partner', 'Summer Intern']
    const places = [['Austin', 'TX'], ['Louisville', 'KY'], [null, null]]
    for (let i = 0; i < 400; i++) {
      const [city, state] = places[i % places.length]
      const opened = T0.getTime() - (i % 60) * DAY
      const archived = i % 4 === 0 ? new Date(opened + (i % 7) * DAY) : null
      table.set(
        `j${i}`,
        mrow(`j${i}`, {
          title: titles[i % titles.length],
          level: i % 3 === 0 ? 'DIRECTOR' : 'SENIOR',
          industry: i % 5 === 0 ? null : i % 2 ? 'healthcare' : 'financial_services',
          locationCity: city,
          locationState: state,
          location: city ? `${city}, ${state}` : 'Remote',
          workArrangement: city ? 'onsite' : 'remote',
          createdAt: new Date(opened),
          postedAt: i % 6 === 0 ? new Date(opened - DAY) : null,
          archivedAt: archived && archived.getTime() <= T0.getTime() ? archived : null,
          closeReason: archived && archived.getTime() <= T0.getTime() ? (i % 8 === 0 ? 'duplicate' : 'removed') : null,
        })
      )
    }
    // Last night's stored copy, through the codec, in two parts.
    const night0 = fullRead(table, T0)
    const pool = new Map<string, string>()
    const stored = [encodeMarketRows(night0.slice(0, 150)), encodeMarketRows(night0.slice(150))].flatMap((p) => decodeMarketRows(JSON.parse(JSON.stringify(p)), pool)!)
    expect(stored).toEqual(night0)

    // A day of changes: new jobs, closures, an edited title, a job moved out of scope.
    const changed = new Set<string>()
    const touch = (id: string, over: Partial<MarketRow>) => {
      table.set(id, { ...(table.get(id) ?? mrow(id)), ...over })
      changed.add(id)
    }
    for (let i = 0; i < 20; i++) touch(`new${i}`, { createdAt: new Date(T1.getTime() - (i % 3) * 3_600_000), title: titles[i % titles.length] })
    for (const id of ['j1', 'j2', 'j3', 'j5']) touch(id, { archivedAt: new Date(T1.getTime() - 3_600_000), closeReason: id === 'j5' ? 'duplicate' : 'expired' })
    touch('j7', { title: 'Director of Marketing', level: 'DIRECTOR' })
    touch('j9', { workArrangement: 'remote' })
    // Out of scope now (the SQL's status / scope filter): the whole read no longer returns it, nor does the changed-rows read.
    table.delete('j11')
    changed.add('j11')

    const fresh = [...changed].map((id) => table.get(id)).filter((r): r is MarketRow => !!r && marketRowCounts(r, T1))
    const carried = carryForward(stored, changed, fresh, (r) => marketRowCounts(r, T1))
    const whole = fullRead(table, T1)

    expect(new Set(carried.map((r) => r.id))).toEqual(new Set(whole.map((r) => r.id)))
    const a = marketInputs(carried)
    const b = marketInputs(whole)
    expect(sortStats(aggregateStats(a.inputs, T1))).toEqual(sortStats(aggregateStats(b.inputs, T1)))
    expect(aggregateCityStats(a.cityInputs).length).toBe(aggregateCityStats(b.cityInputs).length)
    // Some archived rows did age out of the windows between the nights.
    expect(night0.some((r) => !marketRowCounts(r, T1))).toBe(true)
  })

  it('keeps an archived job only while it can count', () => {
    const old = new Date(T0.getTime() - 100 * DAY)
    expect(marketRowCounts(mrow('a', { createdAt: old, archivedAt: new Date(T0.getTime() - DAY), closeReason: 'removed' }), T0)).toBe(true)
    expect(marketRowCounts(mrow('a', { createdAt: old, archivedAt: new Date(T0.getTime() - DAY), closeReason: 'duplicate' }), T0)).toBe(false)
    expect(marketRowCounts(mrow('a', { archivedAt: new Date(T0.getTime() - 50 * DAY), closeReason: 'removed' }), T0)).toBe(false)
    expect(marketRowCounts(mrow('a', { createdAt: old }), T0)).toBe(true)
  })
})

// ── Job occupations ──────────────────────────────────────────────────────────

const empty = (): JobOccupations => ({ socs: new Map(), subs: new Map(), industries: new Map(), skills: new Map(), skillIds: new Map() })
type SocRow = { id: string; socCode: string | null; subFunction: string | null; industry: string | null; skills: string[]; skillIds: string[] }
const soc = (id: string, over: Partial<SocRow> = {}): SocRow => ({ id, socCode: '13-2051.00', subFunction: 'fpa', industry: 'healthcare', skills: ['Excel'], skillIds: ['2.A.1'], ...over })

describe('job occupations carried forward', () => {
  it('equal a whole read after changes, through the snapshot codec', () => {
    const before = [soc('a'), soc('b', { industry: 'financial_services' }), soc('c', { skills: [] }), soc('d', { industry: 'mystery_widgets' })]
    const base = { value: empty(), raw: new Map<string, string>() }
    foldJobSocRows(base, before)
    const enc = JSON.parse(JSON.stringify(encodeOccupations(base.value, base.raw)))
    const carried = { value: decodeOccupations(enc)!, raw: decodeRawIndustries(enc)! }
    expect(carried.raw).toEqual(base.raw)

    // b closed (no fresh row), c gained skills, e is new.
    const after = [soc('a'), soc('c', { skills: ['SQL'] }), soc('d', { industry: 'mystery_widgets' }), soc('e', { socCode: '15-1252.00' })]
    const fresh = after.filter((r) => ['c', 'e'].includes(r.id))
    dropJobSocs(carried, new Set(['b', 'c', 'e']))
    rebucket(carried)
    foldJobSocRows(carried, fresh)

    const whole = { value: empty(), raw: new Map<string, string>() }
    foldJobSocRows(whole, after)
    const sorted = (m: Map<string, unknown>) => new Map([...m].sort(([a], [b]) => a.localeCompare(b)))
    for (const k of ['socs', 'subs', 'industries', 'skills', 'skillIds'] as const) expect(sorted(carried.value[k] as Map<string, unknown>)).toEqual(sorted(whole.value[k] as Map<string, unknown>))
    expect(sorted(carried.raw)).toEqual(sorted(whole.raw))
  })
})

// ── Search facts ─────────────────────────────────────────────────────────────

const fact = (id: string, over: Partial<FactsRow> = {}): FactsRow => ({
  id,
  title: `Analyst ${id}`,
  companyName: 'Acme Corp',
  industry: 'finance',
  socTitle: 'Financial Analysts',
  workArrangement: 'onsite',
  locationCity: 'Austin',
  locationState: 'TX',
  states: null,
  skills: 'excel',
  postingType: 'direct',
  ...over,
})

describe('search facts carried forward', () => {
  it('index the same jobs and counts as a whole read', () => {
    const base = ['a', 'b', 'c', 'd'].map((id) => fact(id))
    const after = [fact('a'), fact('c', { companyName: 'Beta LLC', locationCity: 'Louisville', locationState: 'KY' }), fact('d'), fact('e')]
    const fresh = after.filter((r) => ['c', 'e'].includes(r.id))
    const carried = carryForward(base, new Set(['b', 'c', 'e']), fresh)
    const x = buildSearchIndex(carried)
    const y = buildSearchIndex(after)
    expect([...x.pos.keys()].sort()).toEqual([...y.pos.keys()].sort())
    expect(x.companies).toEqual(y.companies)
    for (const id of y.pos.keys()) expect(x.tables.company[x.company[x.pos.get(id)!]]).toBe(y.tables.company[y.company[y.pos.get(id)!]])
  })
})
