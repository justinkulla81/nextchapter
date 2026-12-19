import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/email/resend-client', () => ({ createResend: () => ({}) }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: () => {} }))
import { summarizeCoverage } from '@/lib/jobs/employer-coverage-report'

describe('employer coverage summary', () => {
  it('groups sites by employer, lists those under half by gap, and names unread well-known employers', () => {
    const s = summarizeCoverage([
      { employer: 'Micron', siteJobs: 3000, heldOpen: 700 },
      { employer: 'Capital One', siteJobs: 2000, heldOpen: 1300 },
      { employer: 'PwC', siteJobs: 500, heldOpen: 10 },
      { employer: 'PwC', siteJobs: 20, heldOpen: 5 },
    ], ['Micron', 'Costco'])
    expect(s.siteJobs).toBe(5520)
    expect(s.under.map((e) => e.employer)).toEqual(['Micron', 'PwC'])
    expect(s.under[1]).toEqual({ employer: 'PwC', siteJobs: 520, shown: 15 })
    expect(s.unread).toEqual(['Costco'])
  })
})
