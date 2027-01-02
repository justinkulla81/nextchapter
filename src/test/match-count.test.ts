import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ held: false, partial: false, compute: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/jobs/board-shortlist', () => ({ boardHeld: () => h.held }))
vi.mock('@/lib/jobs/board-quick', () => ({ quickSource: (needs: { allDates?: boolean }) => ({ rowsFrom: `rows:${needs.allDates}`, partial: () => h.partial }) }))
vi.mock('@/lib/personalization/match-compute', () => ({ computeMatchState: h.compute }))

import { loadMatchCount, loadMatchRun } from '@/lib/personalization/match-count'
import { buildCurrentRead } from '@/lib/reports/market-reality-brief/current-report'

const profile = { id: 'm1' } as Parameters<typeof loadMatchCount>[0]
const state = (matches: number) => ({ counts: { matches, strong: 3 } })

beforeEach(() => {
  h.held = false
  h.partial = false
  h.compute.mockReset()
})

describe('the number of jobs that fit, for a page', () => {
  it('counts over the whole board on a server that holds it', async () => {
    h.held = true
    h.compute.mockResolvedValue(state(500))
    expect(await loadMatchCount(profile)).toEqual({ matches: 500, strong: 3, atLeast: false })
    expect(h.compute).toHaveBeenCalledExactlyOnceWith(profile, { live: true })
  })

  it('counts over the short read, every date included, on a server that does not, and never loads the board', async () => {
    h.compute.mockResolvedValue(state(212))
    expect(await loadMatchCount(profile)).toEqual({ matches: 212, strong: 3, atLeast: true })
    expect(h.compute).toHaveBeenCalledExactlyOnceWith(profile, { rowsFrom: 'rows:true' })
  })

  it('believes a small count only when every job in their field and places was read', async () => {
    h.compute.mockResolvedValue(state(5))
    expect(await loadMatchCount(profile)).toMatchObject({ matches: 5, atLeast: true })
    h.partial = true
    h.compute.mockReset().mockResolvedValueOnce(state(5)).mockResolvedValueOnce(state(90))
    expect(await loadMatchCount(profile)).toEqual({ matches: 90, strong: 3, atLeast: false })
  })

  it('reads any match from a sample when the caller only says "at least", and never says "at least 0"', async () => {
    h.partial = true
    h.compute.mockResolvedValue(state(5))
    expect(await loadMatchRun(profile)).toMatchObject({ scope: 'sample', state: state(5) })
    h.partial = false
    h.compute.mockReset().mockResolvedValueOnce(state(0)).mockResolvedValueOnce(state(0))
    expect(await loadMatchRun(profile, { countOnly: true })).toMatchObject({ scope: 'all', state: state(0) })
    expect(h.compute).toHaveBeenLastCalledWith(profile, { countOnly: true })
  })

  it('has no count, and loads no board for it, when matching has nothing to go on', async () => {
    h.compute.mockResolvedValue(null)
    expect(await loadMatchCount(profile)).toBeNull()
    expect(h.compute).toHaveBeenCalledTimes(1)
  })
})

describe('how the report says it', () => {
  const line = (atLeast?: boolean) => buildCurrentRead({ hiringCase: [], launchpad: [], objections: [], market: { openRoles: 1212, atLeast, targetLabel: 'finance', trend: null } }).market?.line
  it('says "At least" for a count over part of the board', () => {
    expect(line(true)).toBe('At least 1,212 open roles fit finance.')
    expect(line(false)).toBe('1,212 open roles fit finance.')
  })
})
