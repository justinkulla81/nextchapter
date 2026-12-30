import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ queryRaw: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRawUnsafe: db.queryRaw, exclusiveJobPosting: { count: vi.fn(), findMany: vi.fn() } } }))
vi.mock('@/lib/companies/posting-company', () => ({ linkPostingsToCompanies: vi.fn() }))

import { CLOSE_PAGE, closeArchivedOpenings, closeArchivedSince, sweepOpenOpenings, SWEEP_WINDOW } from '@/lib/companies/job-openings'
import { closeFromFrom, companyIdsOldestProfileFirst, openingIdsToPrice, sweepAfterFrom } from '@/lib/companies/hiring-index'

beforeEach(() => db.queryRaw.mockReset())

describe('closeArchivedOpenings', () => {
  it('continues each batch after the last url of the one before, and stops on a short batch', async () => {
    db.queryRaw.mockResolvedValueOnce([{ n: 5000, last: 'https://a/5000' }]).mockResolvedValueOnce([{ n: 12, last: 'https://a/5100' }])
    expect(await closeArchivedOpenings()).toBe(5012)
    expect(db.queryRaw).toHaveBeenCalledTimes(2)
    expect(db.queryRaw.mock.calls[0].slice(1)).toEqual([''])
    expect(db.queryRaw.mock.calls[1].slice(1)).toEqual(['https://a/5000'])
  })

  it('hands a run with `since` to the paged close, from a day before the last good run', async () => {
    db.queryRaw.mockResolvedValueOnce([{ seen: 3, n: 3, at: new Date(), created: new Date(), id: 'x' }])
    const since = new Date('2026-11-07T08:24:00Z')
    expect(await closeArchivedOpenings({ since })).toBe(3)
    const [sql, from] = db.queryRaw.mock.calls[0]
    expect(sql).toContain('p."archivedAt" >= $1')
    expect((from as Date).toISOString()).toBe('2026-11-06T08:24:00.000Z')
  })

  it('does not start another batch past its deadline', async () => {
    db.queryRaw.mockResolvedValue([{ n: 5000, last: 'https://a/x' }])
    await closeArchivedOpenings({ deadline: Date.now() - 1 })
    expect(db.queryRaw).toHaveBeenCalledTimes(1)
  })
})

describe('closeArchivedOpenings keyset', () => {
  it('carries the url bound to the posting side too, so a batch does not walk its url index from the top', async () => {
    db.queryRaw.mockResolvedValueOnce([{ n: 0, last: null }])
    await closeArchivedOpenings()
    expect(db.queryRaw.mock.calls[0][0]).toContain('p.url > $1')
  })
})

describe('closeArchivedSince', () => {
  const at = new Date('2026-12-19T10:00:00.123Z')
  const created = new Date('2026-12-01T00:00:00Z')

  it('walks a fixed page of archived postings at a time, after the last one of the page before, and stops on a short page', async () => {
    db.queryRaw
      .mockResolvedValueOnce([{ seen: CLOSE_PAGE, n: 1700, at, created, id: 'p1' }])
      .mockResolvedValueOnce([{ seen: 12, n: 4, at, created, id: 'p2' }])
    const from = new Date('2026-12-18T08:24:00Z')
    expect(await closeArchivedSince({ from, deadline: Date.now() + 60_000 })).toEqual({ closed: 1704, pages: 2, resumeAt: null })
    const [first, ...firstArgs] = db.queryRaw.mock.calls[0]
    expect(first).toContain(`LIMIT ${CLOSE_PAGE}`)
    expect(first).not.toContain('$2')
    expect(firstArgs).toEqual([from])
    const [second, ...secondArgs] = db.queryRaw.mock.calls[1]
    expect(second).toContain('(p."archivedAt", p."createdAt", p.id) > ($2::timestamp, $3::timestamp, $4::text)')
    expect(secondArgs).toEqual([from, at, created, 'p1'])
  })

  it('stops at its deadline and returns the archive time it reached, so the next run carries on from there', async () => {
    db.queryRaw.mockResolvedValue([{ seen: CLOSE_PAGE, n: 5, at, created, id: 'p1' }])
    expect(await closeArchivedSince({ from: new Date(0), deadline: Date.now() - 1 })).toEqual({ closed: 5, pages: 1, resumeAt: at })
    expect(db.queryRaw).toHaveBeenCalledTimes(1)
  })
})

describe('closeFromFrom', () => {
  it('reads where the close stopped from a ledger note, and null when it finished or the note has none', () => {
    expect(closeFromFrom(JSON.stringify({ sweepAfter: 'https://a/1', closeFrom: '2026-12-19T10:00:00.123Z', step: 'close', ms: 1 }))?.toISOString()).toBe('2026-12-19T10:00:00.123Z')
    expect(closeFromFrom(JSON.stringify({ sweepAfter: null, closeFrom: null }))).toBeNull()
    expect(closeFromFrom(null)).toBeNull()
  })
})

describe('sweepOpenOpenings', () => {
  it('walks fixed windows of open openings from where it was left, and stops at its deadline with the position', async () => {
    db.queryRaw.mockResolvedValue([{ seen: SWEEP_WINDOW, n: 7, last: 'https://a/2' }])
    const r = await sweepOpenOpenings({ after: 'https://a/1', deadline: Date.now() - 1 })
    expect(r).toEqual({ closed: 7, windows: 1, after: 'https://a/2' })
    const [sql, after] = db.queryRaw.mock.calls[0]
    expect(after).toBe('https://a/1')
    expect(sql).toContain(`LIMIT ${SWEEP_WINDOW}`)
    expect(sql).toContain('o."closedAt" IS NULL AND o.url > $1')
  })

  it('starts at the top without a position and returns null once it reaches the last opening', async () => {
    db.queryRaw.mockResolvedValueOnce([{ seen: SWEEP_WINDOW, n: 1, last: 'https://a/5' }]).mockResolvedValueOnce([{ seen: 12, n: 2, last: 'https://z/1' }])
    const r = await sweepOpenOpenings({ after: null, deadline: Date.now() + 60_000 })
    expect(r).toEqual({ closed: 3, windows: 2, after: null })
    expect(db.queryRaw.mock.calls[0][1]).toBe('')
    expect(db.queryRaw.mock.calls[1][1]).toBe('https://a/5')
  })
})

describe('sweepAfterFrom', () => {
  it('reads the position from a ledger note or a result, even one cut at 2,000 characters', () => {
    expect(sweepAfterFrom(JSON.stringify({ sweepAfter: 'https://a/"q"', step: 'sweep', ms: 3 }))).toBe('https://a/"q"')
    expect(sweepAfterFrom(JSON.stringify({ sweepAfter: 'https://a/1', ms: { x: 'y'.repeat(3000) } }).slice(0, 2000))).toBe('https://a/1')
  })

  it('starts at the top when there is no position', () => {
    expect(sweepAfterFrom(null)).toBeNull()
    expect(sweepAfterFrom(JSON.stringify({ sweepAfter: null, step: 'link' }))).toBeNull()
    expect(sweepAfterFrom(JSON.stringify({ step: 'profiles', ms: 4 }))).toBeNull()
    expect(sweepAfterFrom('not json')).toBeNull()
  })
})

describe('openingIdsToPrice', () => {
  it('has no ORDER BY in the SQL (it forced a primary-key walk of the whole table) and returns the ids sorted', async () => {
    db.queryRaw.mockResolvedValue([{ id: 'c' }, { id: 'a' }, { id: 'b' }])
    expect(await openingIdsToPrice({ since: new Date(0), shard: 1 })).toEqual(['a', 'b', 'c'])
    expect(db.queryRaw.mock.calls[0][0]).not.toMatch(/ORDER BY/i)
  })
})

describe('companyIdsOldestProfileFirst', () => {
  it('keeps the database order (oldest profile first, employers with a page before the rest) and reads a bounded list', async () => {
    db.queryRaw.mockResolvedValueOnce([{ id: 'z', stale: 39128 }, { id: 'a', stale: 39128 }])
    expect(await companyIdsOldestProfileFirst(2)).toEqual({ ids: ['z', 'a'], stale: 39128 })
    const [sql, limit] = db.queryRaw.mock.calls[0]
    expect(sql).toMatch(/ORDER BY page DESC, at ASC NULLS FIRST, id LIMIT \$1/)
    expect(limit).toBe(2)
  })

  it('has nothing to do when no company has an opening', async () => {
    db.queryRaw.mockResolvedValueOnce([])
    expect(await companyIdsOldestProfileFirst()).toEqual({ ids: [], stale: 0 })
  })
})
