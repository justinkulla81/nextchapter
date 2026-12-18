import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { mergeCityTops } from '@/lib/places/places'

const e = (name: string, n: number, cid: string | null = name) => ({ name, n, cid, cn: null, linkable: null })

describe('mergeCityTops', () => {
  it('keeps one stored list as it is, cut to the limit', () => {
    expect(mergeCityTops([[e('A', 9), e('B', 5), e('C', 2)]], 2).map((r) => [r.name, r.n])).toEqual([['A', 9], ['B', 5]])
  })

  it('adds up an employer across a city\'s spellings and re-ranks, ties by name', () => {
    const merged = mergeCityTops([[e('A', 9), e('B', 5)], [e('B', 6), e('C', 5), e('Z', 5)]], 4)
    expect(merged.map((r) => [r.name, r.n])).toEqual([['B', 11], ['A', 9], ['C', 5], ['Z', 5]])
  })

  it('keeps two employers with the same name but different companies apart', () => {
    const merged = mergeCityTops([[e('Acme', 4, 'c1')], [e('Acme', 3, 'c2')]], 5)
    expect(merged).toHaveLength(2)
  })
})

describe('storedCityTop (PlaceTopEmployers, built twice a day)', () => {
  const row = (city: string, employers: unknown[], ageMs = 3600_000) => ({ city, employers, computedAt: new Date(Date.now() - ageMs) })

  async function load(rows: unknown[]) {
    vi.resetModules()
    const queryRaw = vi.fn(async () => [{ name: 'Live Co', n: 3, cn: null, cid: null, linkable: null }])
    vi.doMock('@/lib/prisma', () => ({ prisma: { placeTopEmployers: { findMany: vi.fn(async () => rows) }, $queryRaw: queryRaw } }))
    vi.doMock('@/lib/jobs/stored-board-figures', () => ({ readBoardFigure: vi.fn(async () => null) }))
    const mod = await import('@/lib/places/places')
    return { storedCityTop: mod.storedCityTop, queryRaw }
  }

  it("merges the city's stored spellings and never counts live", async () => {
    const { storedCityTop, queryRaw } = await load([row('*', []), row('saint louis', [e('A', 4), e('B', 2)]), row('st louis', [e('B', 3)])])
    const top = await storedCityTop('MO', ['saint louis', 'st louis', 'st. louis'], 10)
    expect(top.map((r) => [r.name, r.openRoles])).toEqual([['B', 5], ['A', 4]])
    expect(queryRaw).not.toHaveBeenCalled()
  })

  it('answers an empty list for a city with no stored row once the state is built', async () => {
    const { storedCityTop, queryRaw } = await load([row('*', [])])
    expect(await storedCityTop('MO', ['nowhere'], 10)).toEqual([])
    expect(queryRaw).not.toHaveBeenCalled()
  })

  it('counts live when the state was not built lately', async () => {
    const { storedCityTop, queryRaw } = await load([row('*', [], 3 * 24 * 3600_000), row('saint louis', [e('A', 4)], 3 * 24 * 3600_000)])
    const top = await storedCityTop('MO', ['saint louis'], 10)
    expect(queryRaw).toHaveBeenCalled()
    expect(top[0].name).toBe('Live Co')
  })
})
