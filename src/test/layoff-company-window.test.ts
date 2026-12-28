import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { windowForRun } from '@/lib/warn/news-check'

const picked = (total: number, now: number) => windowForRun(total, now, 12, 1000).flatMap((w) => Array.from({ length: w.take }, (_, i) => w.skip + i))

describe('windowForRun', () => {
  it('takes every company when the list is short, and none when it is empty', () => {
    expect(picked(5, 0)).toEqual([0, 1, 2, 3, 4])
    expect(picked(0, 0)).toEqual([])
  })

  it('moves to the next 12 each run and wraps past the end', () => {
    expect(picked(30, 1000)[0]).toBe(12)
    expect(picked(30, 2000)).toEqual([24, 25, 26, 27, 28, 29, 0, 1, 2, 3, 4, 5])
  })

  it('reaches every company', () => {
    const seen = new Set(Array.from({ length: 30 }, (_, r) => picked(30, r * 1000)).flat())
    expect(seen.size).toBe(30)
  })
})
