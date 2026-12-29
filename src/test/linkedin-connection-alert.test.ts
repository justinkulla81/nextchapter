import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: () => {} }))
import { connectionAlertText } from '@/lib/linkedin/connection-alert'

describe('LinkedIn connection alert', () => {
  it('says posting is off when there is no connection', () => {
    expect(connectionAlertText(undefined).subject).toBe('LinkedIn posting is off: reconnect the company page')
  })
  it('counts down the days before it lapses', () => {
    expect(connectionAlertText(1).subject).toBe('LinkedIn posting stops in 1 day: reconnect the company page')
    expect(connectionAlertText(5).line).toContain('lapses in 5 days')
  })
})
