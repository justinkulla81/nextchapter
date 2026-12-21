import { describe, it, expect } from 'vitest'
import { computePriority, deadlineUrgency, staleness, warmPathFromContacts } from '@/lib/crm/scoring'

const NOW = new Date('2026-09-11T00:00:00Z')
const base = {
  quality: 'B' as const,
  eligibility: 'FOR_PROFIT_ELIGIBLE' as const,
  warmPath: 0.6,
  nextDueAt: null,
  committedFollowUpAt: null,
  stageProgress: 0.3,
  lastTouchedAt: NOW,
  createdAt: NOW,
  now: NOW,
}
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000)

describe('deadlineUrgency', () => {
  it('peaks inside two weeks and for anything past due', () => {
    expect(deadlineUrgency(days(7), NOW)).toBe(1)
    expect(deadlineUrgency(days(-30), NOW)).toBe(1)
  })
  it('halves between two weeks and two months, then stops counting', () => {
    expect(deadlineUrgency(days(45), NOW)).toBe(0.5)
    expect(deadlineUrgency(days(120), NOW)).toBe(0)
  })
  it('contributes nothing when there is no date', () => {
    // 241 of 252 funding deadline cells are prose like "Rolling".
    expect(deadlineUrgency(null, NOW)).toBe(0)
  })
})

describe('staleness', () => {
  it('measures from creation when nothing was ever logged', () => {
    expect(staleness(null, days(-45), NOW)).toBeCloseTo(0.5, 5)
  })
  it('caps at 90 days so ancient and very ancient rank the same', () => {
    expect(staleness(days(-90), NOW, NOW)).toBe(1)
    expect(staleness(days(-900), NOW, NOW)).toBe(1)
  })
})

describe('computePriority', () => {
  it('ranks an A-grade warm lead above a D-grade cold one', () => {
    const hot = computePriority({ ...base, quality: 'A', warmPath: 1 })
    const cold = computePriority({ ...base, quality: 'D', warmPath: 0.2 })
    expect(hot.score).toBeGreaterThan(cold.score)
  })

  it('caps a nonprofit-only funder below anything winnable, even with a deadline tomorrow', () => {
    // The reason eligibility multiplies instead of subtracting: urgency alone
    // must never float an ineligible funder into the queue.
    const ineligible = computePriority({
      ...base, quality: 'A', warmPath: 1, nextDueAt: days(1), eligibility: 'NONPROFIT_ONLY',
    })
    const mediocreButEligible = computePriority({ ...base, quality: 'C', warmPath: 0.2 })
    expect(ineligible.score).toBeLessThan(mediocreButEligible.score)
  })

  it('treats a promise to a person as at least as urgent as a deadline', () => {
    const promised = computePriority({ ...base, committedFollowUpAt: days(2) })
    const nothing = computePriority(base)
    expect(promised.score).toBeGreaterThan(nothing.score)
  })

  it('takes the more urgent of a deadline and a promise, not the average', () => {
    const both = computePriority({ ...base, nextDueAt: days(120), committedFollowUpAt: days(2) })
    const onlyPromise = computePriority({ ...base, committedFollowUpAt: days(2) })
    expect(both.score).toBe(onlyPromise.score)
  })

  it('does not mark a lead down for never having been contacted (owner, 2026-12-04)', () => {
    const fresh = computePriority(base)
    const untouched = computePriority({ ...base, lastTouchedAt: null, createdAt: days(-200) })
    expect(untouched.score).toBe(fresh.score)
  })

  it('more named contacts rank higher: one 5, two 8, three or more 10', () => {
    expect(computePriority({ ...base, contactCount: 0 }).contacts).toBe(0)
    expect(computePriority({ ...base, contactCount: 1 }).contacts).toBe(5)
    expect(computePriority({ ...base, contactCount: 2 }).contacts).toBe(8)
    expect(computePriority({ ...base, contactCount: 6 }).contacts).toBe(10)
    expect(computePriority({ ...base, contactCount: 2 }).score).toBeGreaterThan(computePriority(base).score)
  })

  it('never returns a negative score', () => {
    const worst = computePriority({
      ...base, quality: 'D', warmPath: 0, stageProgress: 0,
      lastTouchedAt: days(-900), eligibility: 'NONPROFIT_ONLY',
    })
    expect(worst.score).toBeGreaterThanOrEqual(0)
  })
})

describe('warmPathFromContacts', () => {
  it('rates a real first-degree connection highest', () => {
    expect(warmPathFromContacts([{ connectedAt: NOW }])).toBe(1)
  })
  it('rates a known contact without a connection date lower', () => {
    expect(warmPathFromContacts([{ connectedAt: null }])).toBe(0.6)
  })
  it('rates nobody-at-all lowest', () => {
    expect(warmPathFromContacts([])).toBe(0.2)
  })
})

describe('warmPathFromIntroPaths', () => {
  it('takes the best live route rather than averaging them', async () => {
    const { warmPathFromIntroPaths } = await import('@/lib/crm/scoring')
    // One strong route should not be dragged down by three speculative ones.
    expect(warmPathFromIntroPaths([
      { strength: 'STRONG', status: 'IDENTIFIED' },
      { strength: 'UNVERIFIED', status: 'IDENTIFIED' },
      { strength: 'WEAK', status: 'IDENTIFIED' },
    ])).toBe(1)
  })

  it('treats an introduction already made as the strongest possible signal', async () => {
    const { warmPathFromIntroPaths } = await import('@/lib/crm/scoring')
    expect(warmPathFromIntroPaths([{ strength: 'WEAK', status: 'INTRO_MADE' }])).toBe(1)
  })

  it('ignores a declined route so it stops inflating the score', async () => {
    const { warmPathFromIntroPaths } = await import('@/lib/crm/scoring')
    expect(warmPathFromIntroPaths([{ strength: 'STRONG', status: 'DECLINED' }])).toBe(0)
  })

  it('falls back to who you know when no route is recorded', async () => {
    const { bestWarmPath } = await import('@/lib/crm/scoring')
    expect(bestWarmPath([{ connectedAt: new Date() }], [])).toBe(1)
    expect(bestWarmPath([], [{ strength: 'MEDIUM', status: 'IDENTIFIED' }])).toBe(0.7)
  })
})

describe('preconditions', () => {
  it('discounts a lead that needs six months of groundwork first', () => {
    const ready = computePriority({ ...base, quality: 'A' })
    const blocked = computePriority({ ...base, quality: 'A', preconditionLeadTimeDays: 180 })
    expect(blocked.score).toBeLessThan(ready.score)
  })
  it('discounts rather than disqualifies — a strong lead still outranks a weak one', () => {
    const strongButSlow = computePriority({ ...base, quality: 'A', warmPath: 1, preconditionLeadTimeDays: 365 })
    const weakButReady = computePriority({ ...base, quality: 'D', warmPath: 0.2 })
    expect(strongButSlow.score).toBeGreaterThan(weakButReady.score)
  })
  it('costs nothing when nothing stands in the way', () => {
    expect(computePriority({ ...base, preconditionLeadTimeDays: null }).score)
      .toBe(computePriority(base).score)
  })
})

describe('replies and reasons (2026-12-03)', () => {
  const now = new Date('2026-12-03T12:00:00Z')
  const base = {
    quality: 'UNGRADED' as const, eligibility: 'NOT_APPLICABLE' as const, warmPath: 0.2, nextDueAt: null, committedFollowUpAt: null,
    stageProgress: 0, lastTouchedAt: new Date('2026-11-30'), createdAt: new Date('2026-01-01'), now,
  }
  it('a reply in the last two weeks outranks the same contact with none', async () => {
    const { computePriority } = await import('@/lib/crm/scoring')
    const replied = computePriority({ ...base, repliedAt: new Date('2026-11-28') })
    const silent = computePriority(base)
    expect(replied.engagement).toBe(10)
    expect(replied.score).toBeGreaterThan(silent.score)
    expect(computePriority({ ...base, repliedAt: new Date('2026-10-20') }).engagement).toBe(5)
  })
  it('says why in words, the largest reason first', async () => {
    const { computePriority, priorityWhy } = await import('@/lib/crm/scoring')
    const input = { ...base, nextDueAt: new Date('2026-12-08T12:00:00Z'), repliedAt: new Date('2026-11-30T12:00:00Z') }
    expect(priorityWhy(computePriority(input), input)).toBe('due in 5 days · replied 3 days ago')
    expect(priorityWhy(computePriority({ ...base, lastTouchedAt: null, createdAt: new Date('2026-06-01') }), { ...base, lastTouchedAt: null, createdAt: new Date('2026-06-01') })).toBe('no strong signal yet')
    const two = { ...base, contactCount: 2 }
    expect(priorityWhy(computePriority(two), two)).toBe('2 named contacts')
  })
})
