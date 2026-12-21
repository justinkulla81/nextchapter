'use client'

// Preview of the org portal's "What's happening" feed and bell (Talent Hub › What's happening), with sample data and no database.
// Open http://localhost:3000/dev-preview/org-feed (?show=action for "Needs you", ?empty=1 for the empty state, ?bell=1 for the bell).

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { OrgFeedView } from '@/components/org-feed/OrgFeedView'
import { OrgBell } from '@/components/org-feed/OrgBell'
import { isOrgFeedFilter, type OrgFeedItem } from '@/lib/notifications/org-feed-kinds'

const min = 60_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const item = (id: string, kind: string, title: string, body: string, at: number, extra: Partial<OrgFeedItem> = {}): OrgFeedItem => ({
  id, kind, title, body, href: '#', createdAt: ago(at), unread: true, priority: 'normal', sample: false, ...extra,
})

const ITEMS: OrgFeedItem[] = [
  item('1', 'layoff', 'Sample Logistics Co.: 112 jobs cut in Jefferson County, KY', 'In your region. Filed 2026-12-19. Plan the rapid response and reach the people affected.', 4 * min, { priority: 'action' }),
  item('2', 'job_waiting', 'Example Health posted “Revenue cycle analyst”', 'Waiting for your review before NextChapter checks it and it goes on the public board.', 38 * min, { priority: 'action' }),
  item('3', 'member_joined', 'Jordan joined', 'Signed up through your campaign link “Spring LinkedIn ad”.', 75 * min, { sample: true }),
  item('4', 'campaign_visit', '“Spring LinkedIn ad” reached 50 visits', 'Visits counted on your campaign link (crawlers and link previews are not counted).', 3 * 60 * min),
  item('5', 'jobs_count', '4,312 open jobs in Louisville, up 86 since yesterday', 'More live postings than yesterday (2%), from employers’ own career sites.', 5 * 60 * min, { unread: false }),
  item('6', 'ai_budget_100', 'You have used this month’s AI budget', 'New AI work is paused until you approve more or the month resets.', 7 * 60 * min, { priority: 'action' }),
  item('7', 'funding', 'New funding: Workforce Pathways for Displaced Workers', 'You could apply or partner. U.S. Department of Labor · up to $2.5M · closes 2027-02-14.', 26 * 60 * min, { unread: false }),
  item('8', 'partner_joined', 'Jefferson Community College accepted your invitation', 'Review what they offered to do and confirm the partnership.', 50 * 60 * min, { unread: false }),
  item('9', 'job_live', '“Warehouse supervisor” at Sample Logistics Co. is live', 'NextChapter approved it; it is on the public board, marked as posted through you.', 4 * 24 * 60 * min, { unread: false }),
  item('10', 'layoff', 'Example Bank: 45 jobs cut in Clark County, IN', 'In your region. Filed 2026-12-12. Plan the rapid response and reach the people affected.', 9 * 24 * 60 * min, { unread: false, priority: 'action' }),
]

function Preview() {
  const sp = useSearchParams()
  const items = sp.get('empty') === '1' ? [] : ITEMS
  const show = sp.get('show')
  const unread = items.filter((i) => i.unread).length
  return (
    <div className="theme-partner theme-portal min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <p className="text-sm font-semibold">One Louisville (sample)</p>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <OrgBell slug="demo" institutionId="preview" feedHref="#" preview={{ items, unread, open: sp.get('bell') === '1' }} />
            <span className="text-muted-foreground">staff@example.com</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-8 py-6">
        <OrgFeedView slug="demo" institutionId="preview" preview initial={{ items, unread, available: true }} setupTodos={{ count: 3, href: '#' }} initialFilter={isOrgFeedFilter(show) ? show : 'all'} />
      </main>
    </div>
  )
}

export default function OrgFeedPreview() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
