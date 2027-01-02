import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fillEntry, indexGaps } from '@/lib/rankings/index-gaps'
import type { RankingEdition, RankingIndexEntry } from '@/lib/rankings/types'

const rows = vi.hoisted(() => new Map<string, unknown>())
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidateTag: () => {}, unstable_cache: (f: unknown) => f }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    boardFigure: {
      findUnique: async ({ where }: { where: { key: string } }) => (rows.has(where.key) ? { payload: rows.get(where.key) } : null),
      upsert: async ({ where, update }: { where: { key: string }; update: { payload: unknown } }) => { rows.set(where.key, update.payload) },
    },
  },
}))

const entry = (slug: string, editions: string[]) => ({ slug, edition: editions[0], title: slug, topName: 'Old', topValueLabel: '1%', places: 10, group: 'places', editions }) as RankingIndexEntry
const edition = (slug: string, ed: string) => ({ slug, edition: ed, title: slug, family: 'AI', measure: 'ai', scope: { kind: 'national', id: 'us', name: 'United States' }, rows: [{ name: 'New', valueLabel: '9%' }] }) as unknown as RankingEdition

describe('ranking index gaps', () => {
  it('finds stored editions the index lost and ignores retired lists', () => {
    const gaps = indexGaps([entry('a', ['2026-11']), entry('b', ['2026-12', '2026-11'])], [
      { slug: 'a', edition: '2026-11' }, { slug: 'a', edition: '2026-12' }, { slug: 'b', edition: '2026-12' }, { slug: 'retired', edition: '2026-11' },
    ])
    expect([...gaps]).toEqual([['a', ['2026-12']]])
  })
  it('describes the newest edition, and only adds the month when an older one was missing', () => {
    expect(fillEntry(entry('a', ['2026-11']), ['2026-12'], edition('a', '2026-12'))).toMatchObject({ edition: '2026-12', topName: 'New', places: 1, group: 'places', editions: ['2026-12', '2026-11'] })
    expect(fillEntry(entry('a', ['2027-01']), ['2026-12'], null)).toMatchObject({ edition: '2027-01', topName: 'Old', editions: ['2027-01', '2026-12'] })
  })
})

describe('index written twice within five minutes', () => {
  beforeEach(() => rows.clear())
  it('keeps the first write', async () => {
    const { readRankingIndex, readRankingIndexNow, writeRankingIndex } = await import('@/lib/rankings/store')
    await readRankingIndex() // an instance copy from before both writes
    await writeRankingIndex([...(await readRankingIndexNow()), entry('a', ['2026-12'])])
    await writeRankingIndex([...(await readRankingIndexNow()), entry('b', ['2026-12'])])
    expect((await readRankingIndexNow()).map((x) => x.slug)).toEqual(['a', 'b'])
  })
})
