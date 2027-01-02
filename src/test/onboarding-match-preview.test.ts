import { describe, expect, it, vi } from 'vitest'

// match-preview imports the matching engine (database); only what is done with its counts is under test.
const run = vi.hoisted(() => vi.fn())
vi.mock('@/lib/personalization/match-count', () => ({ loadMatchRun: run }))

import { overridesChangeNothing, previewMatchCounts } from '@/lib/onboarding/match-preview'

describe('overridesChangeNothing', () => {
  const stored = { primaryFunction: 'Marketing', highestLevelReached: 'Director', targetRoleType: null }

  it('is true when every answer on screen is what is already stored (a résumé-filled form)', () => {
    expect(overridesChangeNothing(stored, { primaryFunction: 'Marketing', highestLevelReached: 'Director' })).toBe(true)
  })

  it('is true for no overrides at all', () => {
    expect(overridesChangeNothing(stored, {})).toBe(true)
  })

  it('is false once one answer differs, so the stored profile needs its own count', () => {
    expect(overridesChangeNothing(stored, { primaryFunction: 'Marketing', highestLevelReached: 'VP' })).toBe(false)
  })

  it('is false for an answer where nothing is stored yet', () => {
    expect(overridesChangeNothing(stored, { targetRoleType: 'Head of Growth' })).toBe(false)
  })
})

describe('previewMatchCounts', () => {
  const counted = (matches: number, scope: string) => ({ state: { counts: { matches } }, scope })
  const preview = (id: string) =>
    previewMatchCounts({ id, updatedAt: new Date(0), primaryFunction: 'Finance' } as Parameters<typeof previewMatchCounts>[0], 'aiming', { function: 'Marketing', level: 'DIRECTOR' } as Parameters<typeof previewMatchCounts>[2], true)

  it('gives before and after when both were counted over the same jobs', async () => {
    run.mockReset().mockResolvedValueOnce(counted(152, 'field')).mockResolvedValueOnce(counted(110, 'field'))
    expect(await preview('a')).toMatchObject({ baseline: 110, now: 152, scope: 'field' })
  })

  it('gives no "before" when the two were counted differently, or from samples', async () => {
    run.mockReset().mockResolvedValueOnce(counted(152, 'field')).mockResolvedValueOnce(counted(400, 'all'))
    expect(await preview('b')).toMatchObject({ baseline: null, now: 152 })
    run.mockReset().mockResolvedValueOnce(counted(900, 'sample')).mockResolvedValueOnce(counted(910, 'sample'))
    expect(await preview('c')).toMatchObject({ baseline: null, now: 900, scope: 'sample' })
  })
})
