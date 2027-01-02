import { beforeEach, describe, expect, it, vi } from 'vitest'

type Read = { ids: string[]; partial: boolean }
const h = vi.hoisted(() => ({ held: false, reads: {} as Record<string, Read>, compute: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/jobs/board-shortlist', () => ({ boardHeld: () => h.held, levelOnlyFilter: (w: { not?: string }) => (p: { id: string }) => p.id !== w.not }))
vi.mock('@/lib/jobs/board-quick', () => ({
  quickSource: ({ candidate }: { candidate: { city: string } }) => {
    const r = h.reads[candidate.city]
    return {
      rowsFrom: async () => ({ rows: r.ids.map((id) => ({ id })), occupations: { socs: new Map(r.ids.map((id) => [id, 's'])), subs: new Map(), industries: new Map(), skills: new Map(), skillIds: new Map() } }),
      partial: () => r.partial,
    }
  },
}))
vi.mock('@/lib/personalization/match-compute', () => ({ computeMatchState: h.compute, memberLevelWhere: () => ({}) }))

import { loadMatchPair } from '@/lib/personalization/match-pair'

const who = (city: string) => ({ id: 'm1', city }) as unknown as Parameters<typeof loadMatchPair>[0]
const run = (past: string | null = 'old') =>
  loadMatchPair(who('new'), past ? { profile: who(past), dismiss: [] } : null, { deadlineAt: Date.now() + 5_000, timings: { after: {}, before: {}, beforeMs: null } })

/** Judged jobs, by profile; each matches all it sees. */
let seen: Record<string, string[]>
beforeEach(() => {
  seen = {}
  h.held = false
  h.reads = { new: { ids: ['a', 'b'], partial: false }, old: { ids: ['b', 'c'], partial: false } }
  h.compute.mockReset().mockImplementation(async (p: { city: string }, o: { rowsFrom?: (w: object) => Promise<{ rows: { id: string }[] }> }) => {
    const rows = o.rowsFrom ? (await o.rowsFrom(p.city === 'old' ? { not: 'a' } : {})).rows : Array(500)
    if (o.rowsFrom) seen[p.city] = rows.map((r) => r.id)
    return { counts: { matches: rows.length } }
  })
})

describe('matching before and after a saved answer', () => {
  it('uses the whole board on a server that holds it', async () => {
    h.held = true
    expect(await run()).toMatchObject({ scope: 'all', after: { counts: { matches: 500 } }, before: { counts: { matches: 500 } } })
  })

  it('judges both over the jobs found for either, each in its own level window, and never loads the board', async () => {
    expect(await run()).toMatchObject({ scope: 'field', after: { counts: { matches: 3 } }, before: { counts: { matches: 2 } } })
    expect(seen).toEqual({ new: ['a', 'b', 'c'], old: ['b', 'c'] })
    expect(h.compute.mock.calls.every(([, o]) => o.rowsFrom)).toBe(true)
  })

  it('gives no "before" from two different samples, but does when the change left the jobs the same', async () => {
    h.reads.new.partial = h.reads.old.partial = true
    expect(await run()).toMatchObject({ scope: 'sample', before: null })
    h.reads.old.ids = ['b', 'a']
    expect(await run()).toMatchObject({ scope: 'sample', before: { counts: { matches: 1 } } })
  })

  it('waits for the whole board rather than say "at least 0"', async () => {
    h.reads.new.ids = h.reads.old.ids = []
    expect(await run()).toMatchObject({ scope: 'all', after: { counts: { matches: 500 } } })
  })

  it('works with no earlier profile', async () => {
    expect(await run(null)).toMatchObject({ scope: 'field', before: null, after: { counts: { matches: 2 } } })
  })
})
