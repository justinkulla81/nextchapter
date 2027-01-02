import { describe, expect, it } from 'vitest'
import { workableWait } from '@/lib/jobs/workable-feed-rules'

describe('workableWait: a block ending just after the run starts is waited out (2027-01-02)', () => {
  const now = new Date('2027-01-02T05:13:49Z')
  it('reads at once with no block or one that is over', () => {
    expect(workableWait(null, now)).toBe(0)
    expect(workableWait(new Date('2027-01-02T05:00:00Z'), now)).toBe(0)
  })
  it('waits out a block that ends within two minutes', () => {
    expect(workableWait(new Date('2027-01-02T05:14:22Z'), now)).toBe(35_000)
  })
  it('skips the run when the block is longer (a day-long 429)', () => {
    expect(workableWait(new Date('2027-01-02T06:14:22Z'), now)).toBeNull()
  })
})
