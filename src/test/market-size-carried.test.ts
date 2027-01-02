import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

// The carried path of the nightly market-size pass: last night's stored parts, read one at a time, plus the jobs changed since.
const state = vi.hoisted(() => ({ parts: [] as unknown[], fresh: [] as Record<string, unknown>[], changed: new Set<string>(), stats: [] as unknown[], written: [] as unknown[] }))
const tx = {
  marketTargetStat: { deleteMany: async () => ({}), createMany: async ({ data }: { data: unknown[] }) => void state.stats.push(...data) },
  marketCityStat: { deleteMany: async () => ({}), createMany: async () => ({}) },
}
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: async () => state.fresh, $transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx) } }))
vi.mock('@/lib/jobs/facts-changes', async (actual) => ({ ...(await actual<typeof import('@/lib/jobs/facts-changes')>()), changedJobIds: async () => state.changed }))
vi.mock('@/lib/jobs/board-snapshot', () => ({
  snapshotsDisabled: () => false,
  readManifest: async () => ({ at: Date.parse('2026-12-31T08:20:00Z'), parts: state.parts.map((_, i) => `p${i}`) }),
  eachPart: async (_m: unknown, take: (p: unknown, i: number) => boolean) => state.parts.every((p, i) => take(p, i)),
  writeSnapshot: async (_k: string, _f: string, _a: number, parts: (() => unknown)[]) => void (state.written = parts.map((p) => p())),
}))

import { decodeMarketRows, encodeMarketRows, rebuildMarketTargetStats, type MarketRow } from '@/lib/market/market-size-stats'

const now = new Date('2027-01-01T08:20:00Z')
const job = (id: string, over: Partial<MarketRow> = {}): MarketRow => ({
  id, title: 'Financial Analyst', targetFunction: 'Finance', subFunction: null, level: 'MID_IC', industry: null, location: 'Austin, TX', locationCity: 'Austin',
  locationState: 'TX', workArrangement: null, employmentType: 'full_time', postedAt: null, createdAt: new Date('2026-12-28'), archivedAt: null, closeReason: null, ...over,
})

beforeEach(() => {
  state.stats = []
  state.written = []
})

describe('market-size carried forward from stored parts', () => {
  it('keeps unchanged jobs from every part, replaces changed ones and drops ones that left', async () => {
    state.parts = [encodeMarketRows([job('a'), job('b')]), encodeMarketRows([job('c'), job('d')])]
    state.changed = new Set(['b', 'c'])
    state.fresh = [{ ...job('b', { title: 'Controller' }) }, { ...job('e') }]
    const r = await rebuildMarketTargetStats(now)
    expect(r.carried).toBe(true)
    const stored = state.written.flatMap((p) => decodeMarketRows(p)!)
    expect(stored.map((s) => [s.id, s.title])).toEqual([['a', 'Financial Analyst'], ['d', 'Financial Analyst'], ['b', 'Controller'], ['e', 'Financial Analyst']])
    expect(state.stats.find((s) => (s as { fn: string }).fn === '*')).toMatchObject({ openNow: 4 })
  })
})
