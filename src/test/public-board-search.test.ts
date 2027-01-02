import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { Prisma } from '@prisma/client'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))

const raw = vi.fn()
const findWide = vi.fn()
const limits: number[] = []
const scanOpts: ({ noIndexScan?: boolean; customPlan?: boolean } | undefined)[] = []
vi.mock('@/lib/prisma', () => ({
  prisma: {
    // The statement as text, with its values: what the database would be asked.
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      const q = Prisma.sql(strings, ...values)
      return raw(q.sql, q.values)
    },
    exclusiveJobPosting: { findMany: (...a: unknown[]) => findWide(...a) },
  },
}))
vi.mock('@/lib/db/statement-timeout', () => ({
  withStatementTimeout: (q: Promise<unknown>, ms?: number, opts?: { noIndexScan?: boolean; customPlan?: boolean }) => {
    limits.push(ms ?? -1)
    scanOpts.push(opts)
    return q
  },
}))
vi.mock('@/lib/jobs/job-dismiss-server', () => ({ getConfirmedGhostIds: async () => new Set<string>() }))
vi.mock('@/lib/jobs/public-job-page', () => ({ isPublicJob: () => true, isStaleVerified: () => false }))
vi.mock('@/lib/jobs/public-job-page-server', () => ({ PUBLIC_JOB_LIST_SELECT: {}, withDescriptionStubs: async <T,>(rows: T[]) => rows }))
vi.mock('@/lib/seo/topics', () => ({ industryRawValues: () => [] }))

import { COUNT_CAP, isShortTerm, searchPublicBoard } from '@/lib/jobs/public-board'

const light = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `j${i}`, title: `Role ${i}`, companyName: 'Acme', location: 'Louisville, KY', postedAt: new Date('2026-11-01'), createdAt: new Date('2026-11-01'), salaryMin: null, salaryMax: null }))
const found = (matches: number, n: number) => light(n).map((r) => ({ matches, ...r }))
/** What the counting read answers over the cap, or for a page past the end: the count and no row. */
const countOnly = (matches: number) => [{ matches, id: null }]

beforeEach(() => {
  raw.mockReset()
  findWide.mockReset()
  limits.length = 0
  scanOpts.length = 0
  findWide.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id, url: `https://x/${id}`, lastVerifiedAt: new Date(), disclosure: 'OPEN' })))
})

describe('public board search', () => {
  it('answers a search at or under the cap with one read: the exact count and the page', async () => {
    raw.mockResolvedValueOnce(found(40, 40))
    const result = await searchPublicBoard({ q: 'analyst', loc: 'Louisville, KY', remote: false })
    expect(raw).toHaveBeenCalledTimes(1)
    expect(limits).toEqual([10_000])
    expect(scanOpts[0]).toEqual({ noIndexScan: true, customPlan: true, wholeWords: true })
    expect(raw.mock.calls[0][1]).toContain(COUNT_CAP + 1)
    expect(result.total).toBe(40)
    expect(result.totalCapped).toBeUndefined()
    expect(result.jobs.map((j) => j.id).slice(0, 3)).toEqual(['j0', 'j1', 'j2'])
  })

  it('over the cap says the count is capped and reads the page off the date index', async () => {
    raw.mockResolvedValueOnce(countOnly(COUNT_CAP + 1)).mockResolvedValueOnce(light(12))
    const result = await searchPublicBoard({ q: '', loc: ', KY', remote: false })
    expect(raw).toHaveBeenCalledTimes(2)
    expect(limits).toEqual([10_000, 10_000])
    expect(raw.mock.calls[1][0]).toContain('ORDER BY "postedAt" DESC NULLS LAST, "createdAt" DESC')
    expect(scanOpts[1]?.noIndexScan).toBeUndefined()
    expect(result.total).toBe(COUNT_CAP)
    expect(result.totalCapped).toBe(true)
    expect(result.jobs).toHaveLength(12)
  })

  it('answers a search with no matches with none', async () => {
    raw.mockResolvedValueOnce(countOnly(0))
    expect(await searchPublicBoard({ q: 'zzz', loc: '', remote: false })).toEqual({ total: 0, jobs: [], nextOffset: null })
  })

  it('writes the search as the live search index holds it, or the index is not used', async () => {
    raw.mockResolvedValueOnce(countOnly(0))
    await searchPublicBoard({ q: 'data 100%', loc: 'Denver', remote: false })
    const [sql, values] = raw.mock.calls[0]
    const index = readFileSync('prisma/manual/2026-12-28-board-light-row-search-idx.sql', 'utf8')
    for (const part of [`(title || ' ' || "companyName")`, `status = 'approved' AND "archivedAt" IS NULL AND "institutionScopeId" IS NULL AND distribution = 'OPEN'`]) {
      expect(sql).toContain(part)
      expect(index).toContain(part)
    }
    expect(values).toEqual(expect.arrayContaining(['%data%', '%100\\%%', '%Denver%']))
  })

  it('looks a short term up as a whole word, on every read, because the index has no entry for part of one', async () => {
    raw.mockResolvedValueOnce(countOnly(COUNT_CAP + 1)).mockResolvedValueOnce(light(12))
    await searchPublicBoard({ q: 'HR director', loc: 'GA', remote: false })
    expect(raw).toHaveBeenCalledTimes(2)
    for (const [sql, values] of raw.mock.calls) {
      expect(sql.split('OPERATOR(extensions.%>)')).toHaveLength(3)
      expect(values).toEqual(expect.arrayContaining(['HR', '%director%', 'GA']))
      expect(values).not.toContain('%HR%')
      expect(values).not.toContain('%GA%')
    }
    expect(scanOpts.every((o) => (o as { wholeWords?: boolean })?.wholeWords)).toBe(true)
  })

  it('knows which terms the index cannot find by part', () => {
    for (const t of ['HR', 'it', 'GA', 'R', 'C++', 'R&D', 'NY, NY']) expect(isShortTerm(t), t).toBe(true)
    for (const t of ['CPA', 'data', ', KY', 'Austin, TX', '-', '']) expect(isShortTerm(t), t).toBe(false)
  })

  it('looks for C++ as typed, and skips a lone dash', async () => {
    raw.mockResolvedValue(countOnly(0))
    await searchPublicBoard({ q: 'C++', loc: '', remote: false })
    expect(raw.mock.calls[0][0]).toContain('strpos(lower(')
    expect(raw.mock.calls[0][1]).toContain('c++')
    await searchPublicBoard({ q: 'Director - Finance', loc: '', remote: false })
    expect(raw.mock.calls[1][1]).toEqual(expect.arrayContaining(['%Director%', '%Finance%']))
    expect(raw.mock.calls[1][1]).not.toContain('%-%')
  })

  it('finds a state by its code and its name, and a city with either', async () => {
    raw.mockResolvedValue(countOnly(0))
    await searchPublicBoard({ q: '', loc: 'GA', remote: false })
    expect(raw.mock.calls[0][1]).toEqual(expect.arrayContaining(['GA', '%Georgia%']))
    await searchPublicBoard({ q: '', loc: 'Louisville, KY', remote: false })
    expect(raw.mock.calls[1][1]).toEqual(expect.arrayContaining(['%Louisville%', '%Louisville, KY%']))
    expect(raw.mock.calls[1][1].some((v: unknown) => typeof v === 'string' && v.includes('(KY|Kentucky)'))).toBe(true)
  })

  it('hides the settling half of a place from the planner, so it does not count the same place twice', async () => {
    raw.mockResolvedValue(countOnly(0))
    for (const loc of ['GA', 'WA', 'DC', 'Louisville, KY']) {
      raw.mockClear()
      await searchPublicBoard({ q: '', loc, remote: false })
      const sql: string = raw.mock.calls[0][0]
      expect(sql, loc).toMatch(/AND CASE WHEN location ~\*? \S+ OR location .* THEN true ELSE false END/)
      // The half the index answers stays outside it.
      expect(sql.slice(0, sql.indexOf('CASE WHEN')), loc).toMatch(/location (ILIKE|OPERATOR)/)
    }
  })

  it('has statistics on the very text it searches, or the planner guesses how common a word is', () => {
    const text = `title || ' ' || "companyName"`
    expect(readFileSync('prisma/manual/2027-01-02-board-search-text-stats.sql', 'utf8')).toContain(`(${text})`)
    expect(readFileSync('src/lib/jobs/public-board.ts', 'utf8')).toContain(`(${text})`)
  })

  it('skips the count for a search with no terms at all (every live job matches) and says the count is capped', async () => {
    raw.mockResolvedValueOnce(light(12))
    const result = await searchPublicBoard({ q: '', loc: '', remote: false })
    expect(raw).toHaveBeenCalledTimes(1)
    expect(raw.mock.calls[0][0]).toContain('ORDER BY')
    expect(result.total).toBe(COUNT_CAP)
    expect(result.totalCapped).toBe(true)
    expect(result.jobs).toHaveLength(12)
  })

  it('skips the count when the caller only wants the jobs (the saved-search alerts)', async () => {
    raw.mockResolvedValue(light(5))
    const result = await searchPublicBoard({ q: 'analyst', loc: '', remote: false, skipTotal: true })
    expect(raw).toHaveBeenCalledTimes(1)
    expect(raw.mock.calls[0][0]).not.toContain('count(*)')
    expect(result.total).toBe(0)
    expect(result.jobs).toHaveLength(5)
  })

  it('lets a read that cannot finish fail instead of answering with nothing', async () => {
    raw.mockRejectedValue(new Error('canceling statement due to statement timeout'))
    await expect(searchPublicBoard({ q: '', loc: ', KY', remote: false })).rejects.toThrow('statement timeout')
  })
})
