import { describe, expect, it, vi } from 'vitest'

const create = vi.hoisted(() => vi.fn().mockResolvedValue({}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: { cronRun: { create: vi.fn().mockResolvedValue({ id: 'r1' }), update: vi.fn().mockResolvedValue({}) }, analyticsEvent: { create } } }))
vi.mock('@/lib/auth/bearer-secret', () => ({ isBearerAuthorized: () => true }))

import { NextResponse, type NextRequest } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { addRunCost } from '@/lib/ai-spend/run-cost'

const req = { headers: new Headers(), nextUrl: new URL('https://x.test/api/cron/a') } as unknown as NextRequest

describe('withCronRun AI run cost', () => {
  it('records one ai_expensive_run event for a run whose model calls cost $25 or more', async () => {
    create.mockClear()
    await withCronRun('news-discovery', async () => {
      for (let i = 0; i < 3; i++) addRunCost(10)
      return NextResponse.json({ ok: 1 })
    })(req)
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0][0].data.event).toBe('ai_expensive_run')
    expect(create.mock.calls[0][0].data.properties).toMatchObject({ job: 'news-discovery', costUsd: 30, calls: 3, runId: 'r1' })
  })
  it('writes nothing for a cheap run', async () => {
    create.mockClear()
    await withCronRun('a', async () => {
      addRunCost(1)
      return NextResponse.json({ ok: 1 })
    })(req)
    expect(create).not.toHaveBeenCalled()
  })
})
