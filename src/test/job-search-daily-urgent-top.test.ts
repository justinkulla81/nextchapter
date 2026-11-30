import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { topIsUrgent } from '@/lib/job-search-daily/build'
import { isUrgentContent } from '@/lib/job-search-daily/urgent'
import type { UnifiedFollowUpItem } from '@/lib/dashboard/unified-follow-ups'

// Wednesday 2026-12-02, 12:00 UTC (7am Eastern), when the cron runs.
const now = new Date('2026-12-02T12:00:00Z')
const DAY = 86_400_000
const row = (over: Partial<UnifiedFollowUpItem>): UnifiedFollowUpItem => ({
  kind: 'needs-follow-up',
  id: 'x',
  title: 'Pat',
  subtitle: 'Reply to Pat',
  href: '/dashboard/network',
  date: new Date(now.getTime() - DAY),
  needsKind: 'inbound-email',
  ...over,
})

describe('topIsUrgent (the check before an urgent-only email is built)', () => {
  it('is not urgent with no interview and no reply owed', () => {
    expect(topIsUrgent([], [], now)).toBe(false)
    expect(topIsUrgent([row({ kind: 'stale-contact' }), row({ kind: 'unanswered-application' }), row({ kind: 'starred-contact' })], [], now)).toBe(false)
  })

  it('is urgent when someone is waiting on a reply', () => {
    expect(topIsUrgent([row({})], [], now)).toBe(true)
  })

  it('is urgent for an interview booked in the next week, not for one with no time yet', () => {
    const booked = row({ needsKind: 'interview', scheduledTime: new Date(now.getTime() + 2 * DAY) })
    expect(topIsUrgent([booked], [], now)).toBe(true)
    // An invite with no time leads Top 3 as "Interview coming up:", which is not urgent, even with a reply owed behind it.
    expect(topIsUrgent([row({ needsKind: 'interview' }), row({})], [], now)).toBe(false)
  })

  it('counts a thank-you for a calendar "interview" only when it names a company they applied to', () => {
    const meeting = row({ needsKind: 'meeting', meetingEventType: 'INTERVIEW', subtitle: 'Follow up after Interview with Acme Corp' })
    expect(topIsUrgent([meeting], [], now)).toBe(false)
    expect(topIsUrgent([meeting], [{ companyName: 'Acme Corp' }], now)).toBe(true)
  })

  it('agrees with the leads the full build writes', () => {
    for (const lead of ['Today:', 'Tomorrow:', 'Friday:', 'Overdue:', 'Waiting 5 days:', 'Reply today:'])
      expect(isUrgentContent({ priorities: [{ lead }] })).toBe(true)
    for (const lead of ['Interview coming up:', 'Door just opened:', 'Going cold:', 'Follow-up due:', '1 minute:', '2 minutes:', '+10 pts:'])
      expect(isUrgentContent({ priorities: [{ lead }] })).toBe(false)
  })
})
