'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { markAllOrgFeedRead, markOrgFeedItemRead } from '@/app/i/[slug]/(portal)/feed-actions'
import { BellIcon, FeedItemBody, LivePulse } from './FeedParts'
import { useOrgFeed } from './useOrgFeed'
import type { OrgFeedItem } from '@/lib/notifications/org-feed-kinds'

// The bell in the org portal's header: the unread count, and the latest 10 when opened. Opening it does not mark anything read
// (read is shared by the organization's staff, so a glance by one person should not hide an item from the rest); clicking an item
// or "Mark all read" does. It asks for new items every 3 minutes while the tab is visible, and
// right away when the tab becomes visible again.
export function OrgBell({ slug, institutionId, feedHref, preview }: { slug: string; institutionId: string; feedHref: string; preview?: { items: OrgFeedItem[]; unread: number; open?: boolean } }) {
  const feed = useOrgFeed(slug, preview ? { ...preview, available: true } : null, !preview)
  const [open, setOpen] = useState(!!preview?.open)
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!feed.available && feed.status === 'live') return null // the feed is not switched on yet (SQL not applied)

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next) posthog.capture('org_bell_opened', { institutionId, unread: feed.unread })
  }

  const markAll = () => {
    setError(null)
    const before = feed.unread
    feed.markAllReadLocal()
    posthog.capture('org_notifications_marked_read', { institutionId, source: 'bell', unread: before })
    if (preview) return
    start(async () => {
      const r = await markAllOrgFeedRead(slug)
      if (!r.ok) setError(r.error)
    })
  }

  const items = feed.items.slice(0, 10)
  const count = feed.unread

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={count > 0 ? `What's happening, ${count > 99 ? '99+' : count} unread` : "What's happening"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BellIcon className="size-5" />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-action px-1 text-center text-[11px] leading-5 font-semibold text-action-foreground">{count > 99 ? '99+' : count}</span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="What's happening" className="absolute right-0 z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-2 shadow-lg">
          <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
            <LivePulse status={feed.status} updatedAt={feed.updatedAt} onRetry={feed.retry} />
            {count > 0 && (
              <button type="button" onClick={markAll} disabled={pending} className={cn('text-xs font-medium text-muted-foreground hover:text-foreground', pending && 'cursor-wait')}>
                Mark all read
              </button>
            )}
          </div>
          {error && <p className="px-2 pb-2 text-xs text-red-700" role="alert">{error}</p>}
          {feed.status === 'loading' ? (
            <ul className="space-y-2 px-2 py-2" aria-label="Loading updates">
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </ul>
          ) : items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              {feed.status === 'error' ? 'We could not load your updates. Try again in a moment.' : 'Nothing yet. New layoffs in your region, jobs to review, sign-ups and funding show up here as they happen.'}
            </p>
          ) : (
            <ul className="max-h-[26rem] overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    onClick={() => {
                      posthog.capture('org_notification_clicked', { institutionId, notificationId: n.id, kind: n.kind, priority: n.priority, source: 'bell' })
                      if (n.unread) {
                        feed.markReadLocal(n.id)
                        if (!preview) void markOrgFeedItemRead(slug, n.id)
                      }
                      setOpen(false)
                    }}
                    className={cn('block rounded-lg px-3 py-2 transition-colors hover:bg-muted', feed.fresh.has(n.id) && 'animate-in fade-in slide-in-from-top-1 bg-sky-50')}
                  >
                    <FeedItemBody item={n} compact />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border px-2 pt-2 pb-1">
            <Link href={feedHref} onClick={() => setOpen(false)} className="text-sm font-medium text-[color:var(--accent-text,var(--primary))] hover:underline">
              See everything that&apos;s happening
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
