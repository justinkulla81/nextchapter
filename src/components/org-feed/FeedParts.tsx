'use client'

import { useEffect, useState } from 'react'
import { kindLabel, timeAgo, type OrgFeedItem } from '@/lib/notifications/org-feed-kinds'
import type { FeedStatus } from './useOrgFeed'
import { cn } from '@/lib/utils'

// Pieces the bell and the "What's happening" feed share.

/** "Live · updated 2 min ago", with a small pulse while the feed is answering; says so plainly when it is not. */
export function LivePulse({ status, updatedAt, onRetry }: { status: FeedStatus; updatedAt: Date | null; onRetry?: () => void }) {
  // Re-render every 20 seconds so "updated N min ago" stays true.
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 20_000)
    return () => clearInterval(t)
  }, [])
  if (status === 'loading') return <span className="text-xs text-muted-foreground">Connecting…</span>
  if (status !== 'live') {
    return (
      <span className="inline-flex items-center gap-2 text-xs text-muted-foreground" role="status">
        <span className="size-2 rounded-full bg-muted-foreground/50" aria-hidden="true" />
        {status === 'offline' ? 'You are offline. Updates resume when you reconnect.' : 'Updates paused: we could not reach the server.'}
        {onRetry && (
          <button type="button" onClick={onRetry} className="font-medium text-foreground underline underline-offset-2">
            Try again
          </button>
        )}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground" role="status" aria-live="off" suppressHydrationWarning>
      <span className="relative flex size-2" aria-hidden="true">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-600" />
      </span>
      Live{updatedAt ? ` · updated ${timeAgo(updatedAt)}` : ''}
    </span>
  )
}

/** One item: what kind, the headline, the one-line why, when. */
export function FeedItemBody({ item, compact = false }: { item: OrgFeedItem; compact?: boolean }) {
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        {item.unread && <span className="size-2 shrink-0 rounded-full bg-sky-600" aria-label="Unread" />}
        <span className={cn('font-medium', item.priority === 'action' ? 'text-amber-800' : 'text-muted-foreground')}>{item.priority === 'action' ? `${kindLabel(item.kind)} · needs you` : kindLabel(item.kind)}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={item.createdAt} suppressHydrationWarning>{timeAgo(new Date(item.createdAt))}</time>
        {item.sample && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Sample</span>}
      </span>
      <span className={cn('mt-0.5 block font-medium text-foreground', compact ? 'text-sm' : 'text-[15px]', item.unread ? '' : 'font-normal')}>{item.title}</span>
      {item.body && <span className={cn('block text-muted-foreground', compact ? 'line-clamp-2 text-xs' : 'text-sm')}>{item.body}</span>}
    </span>
  )
}

export function BellIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  )
}
