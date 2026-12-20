import { describe, it, expect, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { decodeBoardPart, decodeFacts, decodeFactsPart, isFactsPart, decodeOccupations, encodeBoardPart, encodeFactsPart, encodeOccupations, LIGHT_COLUMNS } from '@/lib/jobs/board-snapshot-codec'
import type { FactsRow } from '@/lib/jobs/board-search-index'
import { LIGHT_SELECT, type LightRow } from '@/lib/jobs/board-light-rows'
import { stillLive } from '@/lib/jobs/board-shortlist'
import { LIKELY_AGE_DAYS, LIKELY_PRIOR_CLOSURES } from '@/lib/jobs/ghost-risk'
import type { JobOccupations } from '@/lib/jobs/search-breadth-server'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 9, 17, 12)

function row(id: string, over: Partial<LightRow> = {}): LightRow {
  return {
    id,
    title: `Director of Finance ${id}`,
    companyName: 'Acme Corp',
    audienceTier: 'PUBLIC',
    source: 'crawler',
    targetFunction: null,
    targetLevel: null,
    targetRemotePolicy: 'remote',
    targetLocation: null,
    location: 'Austin, TX',
    level: 'DIRECTOR',
    sourceCategory: null,
    postedAt: new Date(NOW - 3 * DAY),
    sourceCount: 2,
    salaryMin: 150000,
    salaryMax: null,
    createdAt: new Date(NOW - 2 * DAY),
    employmentType: 'full_time',
    employerSector: null,
    requirementTags: 'clearance',
    ...over,
  }
}

describe('board snapshot codec', () => {
  it('writes every light column', () => {
    expect([...LIGHT_COLUMNS].sort()).toEqual(Object.keys(LIGHT_SELECT).sort())
  })

  it('round-trips rows exactly: values, nulls, dates, key order, expiry and prior closures', () => {
    const rows = [row('a'), row('b', { companyName: 'Beta', location: null, postedAt: null, salaryMin: null, salaryMax: 0, level: null }), row('c')]
    const part = { rows, expires: [NOW + DAY, null, NOW - 1], priors: [0, 1, 0] }
    const decoded = decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart(part))))!
    expect(decoded.rows).toEqual(rows)
    expect(decoded.rows.map((r) => Object.keys(r))).toEqual(rows.map((r) => Object.keys(r)))
    expect(decoded.rows[0].createdAt).toBeInstanceOf(Date)
    expect(decoded.expires).toEqual(part.expires)
    expect(decoded.priors).toEqual(part.priors)
    expect(decoded.titleFns).toBeUndefined()
  })

  it('carries each title\'s function when written', () => {
    const part = { rows: [row('a'), row('b')], expires: [null, null], priors: [0, 0], titleFns: ['Finance', null] }
    expect(decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart(part))))!.titleFns).toEqual(['Finance', null])
  })

  it('shares one string per repeated value', () => {
    const pool = new Map<string, string>()
    const a = decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart({ rows: [row('a')], expires: [null], priors: [0] }))), pool)!
    const b = decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart({ rows: [row('b')], expires: [null], priors: [0] }))), pool)!
    expect(a.rows[0].companyName).toBe(b.rows[0].companyName)
    expect(pool.get('Acme Corp')).toBe('Acme Corp')
  })

  it('refuses a part written for other columns', () => {
    const e = encodeBoardPart({ rows: [row('a')], expires: [null], priors: [0] })
    expect(decodeBoardPart({ ...e, cols: [...e.cols, 'extra'] })).toBeNull()
    expect(decodeBoardPart({ ...e, v: 3 })).toBeNull()
  })

  it('round-trips the job-occupation maps, in id order', () => {
    const o: JobOccupations = {
      socs: new Map([['b', '11-3031.00'], ['a', '13-2011.00']]),
      subs: new Map([['c', 'fpa']]),
      industries: new Map([['a', 'healthcare']]),
      skills: new Map([['a', ['excel', 'sql']]]),
      skillIds: new Map([['b', ['2.A.1.a']]]),
    }
    const d = decodeOccupations(JSON.parse(JSON.stringify(encodeOccupations(o))))!
    expect(d.socs).toEqual(o.socs)
    expect([...d.socs.keys()]).toEqual(['a', 'b'])
    expect(d.subs).toEqual(o.subs)
    expect(d.industries).toEqual(o.industries)
    expect(d.skills).toEqual(o.skills)
    expect(d.skillIds).toEqual(o.skillIds)
  })
})

describe('search facts codec', () => {
  const fact = (id: string, over: Partial<FactsRow> = {}): FactsRow => ({
    id,
    title: `Analyst ${id}`,
    companyName: 'Acme Corp',
    industry: 'finance',
    socTitle: 'Financial Analysts',
    workArrangement: 'remote',
    locationCity: 'Austin',
    locationState: 'TX',
    states: 'TX,OK',
    skills: 'excel sql',
    postingType: 'direct',
    ...over,
  })

  it('round-trips rows through JSON, nulls included', () => {
    const rows = [fact('a'), fact('b', { industry: null, socTitle: null, workArrangement: null, locationCity: null, locationState: null, states: null, skills: null, postingType: null })]
    const parts = [JSON.parse(JSON.stringify(encodeFactsPart(rows)))]
    expect(decodeFacts(parts)).toEqual(rows)
  })

  it('reads a row with no postingType as null, which the index treats the same', () => {
    const { postingType: _p, ...bare } = fact('a')
    expect(decodeFacts([encodeFactsPart([bare])])).toEqual([{ ...bare, postingType: null }])
  })

  it('keeps the order across several parts and writes each repeated string once per part', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => fact(id))
    const parts = [encodeFactsPart(rows.slice(0, 3)), encodeFactsPart(rows.slice(3))]
    expect(parts[0].strings.filter((x) => x === 'Acme Corp')).toHaveLength(1)
    expect(decodeFacts(JSON.parse(JSON.stringify(parts)))!.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('gives one string object for a value repeated across parts', () => {
    const rows = decodeFacts(JSON.parse(JSON.stringify([encodeFactsPart([fact('a')]), encodeFactsPart([fact('b')])])))!
    expect(rows[0].companyName).toBe(rows[1].companyName)
  })

  it('refuses a part in another format, so the caller reads the database', () => {
    expect(decodeFacts([{ v: 2, ids: [], strings: [] }])).toBeNull()
    expect(decodeFacts([null])).toBeNull()
  })

  it('reads one part at a time with decodeFactsPart, and checks a part before any is fed', () => {
    const rows = [fact('a'), fact('b')]
    const part = JSON.parse(JSON.stringify(encodeFactsPart(rows)))
    expect(isFactsPart(part)).toBe(true)
    expect(decodeFactsPart(part)).toEqual(rows)
    expect(isFactsPart({ v: 2, ids: [], strings: [] })).toBe(false)
    expect(isFactsPart(null)).toBe(false)
    expect(decodeFactsPart({ v: 1 })).toBeNull()
  })

})

describe('stillLive: a held board brought up to now, as a fresh read would give it', () => {
  const board = (rows: LightRow[], expires: number[], priors: number[]) => ({ rows, expires: Float64Array.from(expires), priors: Uint32Array.from(priors) })

  it('keeps the same object when nothing expired or aged out', () => {
    const b = board([row('a'), row('b')], [NOW + DAY, NaN], [0, 1])
    expect(stillLive(b, NOW)).toBe(b)
  })

  it('drops jobs that expired (expiresAt > now keeps, as the board query does)', () => {
    const b = board([row('a'), row('b'), row('c')], [NOW, NOW - 1, NaN], [0, 0, 0])
    expect(stillLive(b, NOW).rows.map((r) => r.id)).toEqual(['c'])
  })

  it('drops jobs that aged into likely ghost risk, with the prior closures they were read with', () => {
    const old = row('old', { createdAt: new Date(NOW - (LIKELY_AGE_DAYS + 0.5) * DAY) })
    const edge = row('edge', { createdAt: new Date(NOW - LIKELY_AGE_DAYS * DAY) })
    const reposted = row('rep')
    const b = board([old, edge, reposted], [NaN, NaN, NaN], [0, 1, LIKELY_PRIOR_CLOSURES])
    const out = stillLive(b, NOW)
    expect(out.rows.map((r) => r.id)).toEqual(['edge'])
    expect(Array.from(out.priors)).toEqual([1])
  })

  it('keeps an old direct listing the employer still lists, unless another signal joins the age', () => {
    const created = new Date(NOW - (LIKELY_AGE_DAYS + 30) * DAY)
    const listed = row('listed', { createdAt: created })
    const relisted = row('relisted', { createdAt: created })
    const lapsed = row('lapsed', { createdAt: created })
    const b = board([listed, relisted, lapsed], [NaN, NaN, NaN], [0, 1, 0])
    const verified = new Map([['listed', NOW - DAY], ['relisted', NOW - DAY], ['lapsed', NOW - 20 * DAY]])
    expect(stillLive(b, NOW, verified).rows.map((r) => r.id)).toEqual(['listed'])
    // without the still-listed lookup, age alone drops all three as before
    expect(stillLive(b, NOW).rows).toEqual([])
  })
})

describe('stillLive with parked rows: what a whole read would give, without one', () => {
  const key = (id: string) => `acme corp|director of finance ${id}|austin, tx`
  const held = (rows: LightRow[], priors: number[], parked: LightRow[] = [], countsRef: Map<string, number> | null = null) => ({
    rows,
    expires: Float64Array.from(rows.map(() => NaN)),
    priors: Uint32Array.from(priors),
    parked,
    parkedExpires: Float64Array.from(parked.map(() => NaN)),
    countsRef,
  })

  it('parks a row whose closures rose to likely ghost risk when the nightly counts move, and keeps the rest', () => {
    const before = new Map<string, number>()
    const b = held([row('a'), row('b')], [0, 0], [], before)
    const after = new Map([[key('b'), LIKELY_PRIOR_CLOSURES]])
    const out = stillLive(b, NOW, new Map(), after)
    expect(out.rows.map((r) => r.id)).toEqual(['a'])
    expect(out.parked.map((r) => r.id)).toEqual(['b'])
    expect(out.countsRef).toBe(after)
  })

  it('puts a parked row back, in id order and with its new prior, when its closures fall', () => {
    const counts = new Map([[key('b'), 1]])
    const b = held([row('a'), row('c')], [0, 0], [row('b')], new Map([[key('b'), LIKELY_PRIOR_CLOSURES]]))
    const out = stillLive(b, NOW, new Map(), counts)
    expect(out.rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(Array.from(out.priors)).toEqual([0, 1, 0])
    expect(out.parked).toEqual([])
  })

  it('puts back an old direct listing once the employer is seen still listing it, and parks it again when that lapses', () => {
    const old = row('old', { createdAt: new Date(NOW - (LIKELY_AGE_DAYS + 10) * DAY) })
    const counts = new Map<string, number>()
    const b = held([row('a')], [0], [old], counts)
    const back = stillLive(b, NOW, new Map([['old', NOW - DAY]]), counts)
    expect(back.rows.map((r) => r.id)).toEqual(['a', 'old'])
    const lapsed = stillLive(back, NOW, new Map(), counts)
    expect(lapsed.rows.map((r) => r.id)).toEqual(['a'])
    expect(lapsed.parked.map((r) => r.id)).toEqual(['old'])
  })

  it('drops parked rows that expired, and returns the same object when nothing moved', () => {
    const counts = new Map([[key('p'), LIKELY_PRIOR_CLOSURES]])
    const b = { ...held([row('a')], [0], [row('p')], counts), parkedExpires: Float64Array.from([NOW - 1]) }
    expect(stillLive(b, NOW, new Map(), counts).parked).toEqual([])
    const still = held([row('a')], [0], [row('p')], counts)
    expect(stillLive(still, NOW, new Map(), counts)).toBe(still)
  })

  it('matches a whole read across closures, still-listed changes, expiry and age', () => {
    const counts = new Map([[key('two'), 2], [key('one'), 1]])
    const oldListed = row('oldlisted', { createdAt: new Date(NOW - (LIKELY_AGE_DAYS + 5) * DAY) })
    const oldLapsed = row('oldlapsed', { createdAt: new Date(NOW - (LIKELY_AGE_DAYS + 5) * DAY) })
    const all = [row('a'), row('one'), row('two'), oldListed, oldLapsed, row('gone')]
    const listed = new Map([['oldlisted', NOW - DAY]])
    // Read yesterday with no closures and every old listing confirmed: everything kept.
    const yesterday = { ...held(all, all.map(() => 0), [], new Map()), expires: Float64Array.from(all.map((r) => (r.id === 'gone' ? NOW - 1 : NaN))) }
    const carried = stillLive(yesterday, NOW, listed, counts)
    // A whole read now: unexpired, and not likely ghost risk with today's counts and confirmations.
    expect(carried.rows.map((r) => r.id).sort()).toEqual(['a', 'oldlisted', 'one'].sort())
    expect(carried.parked.map((r) => r.id).sort()).toEqual(['oldlapsed', 'two'])
  })
})

describe('board snapshot parts mark kept and parked rows', () => {
  it('round-trips the kind, and an older part has none', () => {
    const part = { rows: [row('a')], expires: [null], priors: [0] }
    expect(decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart({ ...part, kind: 'parked' }))))?.kind).toBe('parked')
    expect(decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart({ ...part, kind: 'kept' }))))?.kind).toBe('kept')
    expect(decodeBoardPart(JSON.parse(JSON.stringify(encodeBoardPart(part))))?.kind).toBeUndefined()
  })
})
