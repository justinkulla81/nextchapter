import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { retryOnDeadlock } from '@/lib/jobs/liveness-store'

describe('retryOnDeadlock', () => {
  it('tries again after a deadlock, and not after other errors', async () => {
    let n = 0
    await expect(retryOnDeadlock(async () => { if (++n < 2) throw new Error('Code: `40P01`. deadlock detected'); return 7 })).resolves.toBe(7)
    expect(n).toBe(2)
    await expect(retryOnDeadlock(async () => { throw new Error('other') })).rejects.toThrow('other')
  })
})
