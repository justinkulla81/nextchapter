import { describe, expect, it } from 'vitest'
import { shouldAlert } from '@/lib/cron/health'

const now = new Date('2026-12-28T16:00:00Z')
const hoursAgo = (n: number) => new Date(now.getTime() - n * 3_600_000)

describe('shouldAlert', () => {
  it('mentions a new failure, or a new kind of trouble, right away', () => {
    expect(shouldAlert({ health: 'failed', lastStartedAt: hoursAgo(1) }, undefined, now)).toBe(true)
    expect(shouldAlert({ health: 'timed_out', lastStartedAt: hoursAgo(1) }, { reason: 'failed', alertedAt: hoursAgo(1) }, now)).toBe(true)
  })
  it('does not repeat a weekly job’s one bad run every day', () => {
    expect(shouldAlert({ health: 'timed_out', lastStartedAt: hoursAgo(145) }, { reason: 'timed_out', alertedAt: hoursAgo(25) }, now)).toBe(false)
  })
  it('repeats after a day when the job ran again and is still broken', () => {
    expect(shouldAlert({ health: 'failed', lastStartedAt: hoursAgo(2) }, { reason: 'failed', alertedAt: hoursAgo(25) }, now)).toBe(true)
    expect(shouldAlert({ health: 'failed', lastStartedAt: hoursAgo(2) }, { reason: 'failed', alertedAt: hoursAgo(5) }, now)).toBe(false)
  })
  it('keeps mentioning a job that has stopped starting', () => {
    expect(shouldAlert({ health: 'overdue', lastStartedAt: hoursAgo(300) }, { reason: 'overdue', alertedAt: hoursAgo(25) }, now)).toBe(true)
  })
})
