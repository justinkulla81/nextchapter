import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))

const HOUR = 3600_000

async function load(marker: { ageMs: number; stats: unknown } | null, rows: unknown[] = []) {
  vi.resetModules()
  const queryRaw = vi.fn(async () => rows)
  const findUnique = vi.fn(async () => (marker ? { computedAt: new Date(Date.now() - marker.ageMs), stats: marker.stats } : null))
  vi.doMock('@/lib/prisma', () => ({ prisma: { placeTopEmployers: { findUnique }, $queryRaw: queryRaw } }))
  return { ...(await import('@/lib/places/places')), queryRaw }
}

describe('stored area figures (PlaceTopEmployers)', () => {
  it('reads the stored employers when the state was built lately', async () => {
    const row = { name: 'A', n: 5, cn: null, cid: null, linkable: null }
    const { storedAreaEmployers } = await load({ ageMs: HOUR, stats: null }, [row])
    expect(await storedAreaEmployers('KY', ['louisville'], 10)).toEqual([row])
  })

  it('answers null, so the caller counts live, when the state was not built or the build is old', async () => {
    for (const marker of [null, { ageMs: 72 * HOUR, stats: {} }]) {
      const { storedAreaEmployers, storedAreaStats, queryRaw } = await load(marker)
      expect(await storedAreaEmployers('KY', ['louisville'], 10)).toBeNull()
      expect(await storedAreaStats('KY', ['louisville'])).toBeNull()
      expect(queryRaw).not.toHaveBeenCalled()
    }
  })

  it('does not report zero jobs from a build made before the counts were stored', async () => {
    const { storedAreaStats, queryRaw } = await load({ ageMs: HOUR, stats: null })
    expect(await storedAreaStats('KY', ['louisville'])).toBeNull()
    expect(queryRaw).not.toHaveBeenCalled()
  })

  it('returns the added-up counts, with no functions as an empty list', async () => {
    const { storedAreaStats } = await load({ ageMs: HOUR, stats: {} }, [{ n: 7, entry: 2, noexp: 1, ai: 3, fns: null }])
    expect(await storedAreaStats('KY', ['louisville'])).toEqual({ tot: { n: 7, entry: 2, noexp: 1, ai: 3 }, fns: [] })
  })
})
