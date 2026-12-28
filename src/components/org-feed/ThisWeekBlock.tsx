'use client'

import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import type { OrgFeedItem } from '@/lib/notifications/org-feed-kinds'
import { FeedItemBody } from './FeedParts'

// Talent Hub Home's "This week" (owner, 2026-12-21): the newest few items of the "What's happening" feed, with the full feed one click
// away. Items from the last seven days; in a quiet week the latest three, labeled as such, so the block never reads empty.

const WEEK = 7 * 86_400_000

export function ThisWeekBlock({ institutionId, items, feedHref, now }: { institutionId: string; items: OrgFeedItem[]; feedHref: string; now: number }) {
  const week = items.filter((i) => now - new Date(i.createdAt).getTime() < WEEK).slice(0, 4)
  const shown = week.length ? week : items.slice(0, 3)
  const quiet = week.length === 0
  return (
    <section aria-labelledby="this-week" className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="this-week" className="text-base font-semibold">This week</h2>
        <Link
          href={feedHref}
          onClick={() => posthog.capture('home_this_week_feed_opened', { institutionId, items: shown.length, quiet })}
          className="text-sm font-medium text-primary hover:underline"
        >
          See everything in What’s happening
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Layoffs in your region, new sign-ups, campaign milestones and funding show here as they happen.</p>
      ) : (
        <>
          {quiet && <p className="text-xs text-muted-foreground">A quiet week. The latest from your feed:</p>}
          <ul className="divide-y divide-border">
            {shown.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => posthog.capture('home_this_week_item_opened', { institutionId, notificationId: item.id, kind: item.kind, priority: item.priority })}
                  className="block py-2.5 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <FeedItemBody item={item} compact />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
