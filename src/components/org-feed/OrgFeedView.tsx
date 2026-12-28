'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { feedGroup, matchesFilter, ORG_FEED_FILTERS, type OrgFeedFilter, type OrgFeedItem } from '@/lib/notifications/org-feed-kinds'
import { dismissOrgFeedItem, markAllOrgFeedRead, markOrgFeedItemRead, restoreOrgFeedItem } from '@/app/i/[slug]/(portal)/feed-actions'
import { FeedItemBody, LivePulse } from './FeedParts'
import { useOrgFeed } from './useOrgFeed'

export interface OrgFeedViewProps {
  slug: string
  institutionId: string
  initial: { items: OrgFeedItem[]; unread: number; available: boolean }
  /** Standing setup to-dos left (another build); null hides the line. `href` is a full path. */
  setupTodos: { count: number; href: string } | null
  initialFilter?: OrgFeedFilter
  /** A preview with no server (dev-preview): polling and writes are off. */
  preview?: boolean
}

// "What's happening": everything that happened for the organization, newest first, grouped by today and this week. One primary
// action (Mark all read); each item has a one-line why and a link, and can be dismissed (with an undo).
export function OrgFeedView(props: OrgFeedViewProps) {
  const { slug, institutionId, setupTodos, preview } = props
  const feed = useOrgFeed(slug, props.initial, !preview)
  const [filter, setFilter] = useState<OrgFeedFilter>(props.initialFilter ?? 'all')
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [undo, setUndo] = useState<OrgFeedItem | null>(null)
  const opened = useRef(false)

  useEffect(() => {
    if (opened.current) return
    opened.current = true
    posthog.capture('org_feed_opened', { institutionId, items: props.initial.items.length, unread: props.initial.unread, filter })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])

  const shown = useMemo(() => feed.items.filter((i) => matchesFilter(i, filter)), [feed.items, filter])
  const counts = useMemo(() => Object.fromEntries(ORG_FEED_FILTERS.map((f) => [f.key, feed.items.filter((i) => matchesFilter(i, f.key)).length])) as Record<OrgFeedFilter, number>, [feed.items])
  const groups = useMemo(() => {
    const out: { label: string; items: OrgFeedItem[] }[] = []
    for (const i of shown) {
      const g = feedGroup(new Date(i.createdAt))
      const last = out[out.length - 1]
      if (last?.label === g) last.items.push(i)
      else out.push({ label: g, items: [i] })
    }
    return out
  }, [shown])

  const choose = (f: OrgFeedFilter) => {
    if (f === filter) return
    posthog.capture('org_feed_filter_changed', { institutionId, from: filter, to: f, items: counts[f] })
    setFilter(f)
  }

  const markAll = () => {
    setError(null)
    posthog.capture('org_notifications_marked_read', { institutionId, source: 'feed', unread: feed.unread })
    feed.markAllReadLocal()
    if (preview) return
    start(async () => {
      const r = await markAllOrgFeedRead(slug)
      if (!r.ok) setError(r.error)
    })
  }

  const dismiss = (item: OrgFeedItem) => {
    setError(null)
    posthog.capture('org_notification_dismissed', { institutionId, notificationId: item.id, kind: item.kind, priority: item.priority })
    feed.dismissLocal(item.id)
    setUndo(item)
    if (preview) return
    start(async () => {
      const r = await dismissOrgFeedItem(slug, item.id)
      if (!r.ok) {
        feed.restoreLocal(item)
        setUndo(null)
        setError(r.error)
      }
    })
  }

  const restore = () => {
    if (!undo) return
    const item = undo
    setUndo(null)
    feed.restoreLocal(item)
    posthog.capture('org_notification_restored', { institutionId, notificationId: item.id, kind: item.kind })
    if (preview) return
    start(async () => {
      const r = await restoreOrgFeedItem(slug, item.id)
      if (!r.ok) setError(r.error)
    })
  }

  const open = (item: OrgFeedItem) => {
    posthog.capture('org_notification_clicked', { institutionId, notificationId: item.id, kind: item.kind, priority: item.priority, source: 'feed', filter })
    if (item.unread) {
      feed.markReadLocal(item.id)
      if (!preview) void markOrgFeedItemRead(slug, item.id)
    }
  }

  if (!feed.available) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        Your updates feed is being switched on. Check back shortly; nothing you need to do.
      </div>
    )
  }

  return (
    <div className={cn('max-w-3xl space-y-5', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">What&apos;s happening</h2>
          <LivePulse status={feed.status} updatedAt={feed.updatedAt} onRetry={feed.retry} />
        </div>
        {feed.unread > 0 && (
          <button
            type="button"
            onClick={markAll}
            disabled={pending}
            className={cn('rounded-md bg-action px-4 py-2 text-sm font-semibold text-action-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2', pending && 'cursor-wait')}
          >
            Mark all {feed.unread > 99 ? '99+' : feed.unread} read
          </button>
        )}
      </div>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {ORG_FEED_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => choose(f.key)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
              filter === f.key ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:bg-muted',
            )}
          >
            {f.label}
            {counts[f.key] > 0 && f.key !== 'all' && <span className={cn('ml-1.5 text-xs', filter === f.key ? 'opacity-80' : 'text-muted-foreground')}>{counts[f.key]}</span>}
          </button>
        ))}
      </div>

      {filter === 'action' && setupTodos && setupTodos.count > 0 && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {setupTodos.count} setup {setupTodos.count === 1 ? 'step is' : 'steps are'} still open.{' '}
          <Link href={setupTodos.href} className="font-medium underline underline-offset-2" onClick={() => posthog.capture('org_notification_clicked', { institutionId, kind: 'setup_todos', source: 'feed', filter })}>
            Finish setup
          </Link>
        </p>
      )}

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {undo && (
        <p className="flex items-center gap-3 rounded-lg bg-muted px-4 py-2 text-sm" role="status">
          Dismissed “{undo.title.length > 60 ? `${undo.title.slice(0, 57)}…` : undo.title}”.
          <button type="button" onClick={restore} className="font-medium underline underline-offset-2">
            Undo
          </button>
        </p>
      )}

      {feed.status === 'loading' ? (
        <ul className="space-y-3" aria-label="Loading updates">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
          ))}
        </ul>
      ) : shown.length === 0 ? (
        <EmptyFeed filter={filter} hasAny={feed.items.length > 0} error={feed.status === 'error'} onRetry={feed.retry} />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label} className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</h3>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {g.items.map((i) => (
                  <li key={i.id} className={cn('flex items-start gap-2 px-4 py-3 transition-colors', feed.fresh.has(i.id) && 'animate-in fade-in slide-in-from-top-2 bg-sky-50 duration-500', i.priority === 'action' && i.unread && 'border-l-4 border-l-amber-400')}>
                    <Link href={i.href} onClick={() => open(i)} className="min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2">
                      <FeedItemBody item={i} />
                    </Link>
                    <button type="button" onClick={() => dismiss(i)} aria-label={`Dismiss: ${i.title}`} className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2">
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function EmptyFeed({ filter, hasAny, error, onRetry }: { filter: OrgFeedFilter; hasAny: boolean; error: boolean; onRetry: () => void }) {
  if (error && !hasAny) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground" role="alert">
        We could not load your updates.{' '}
        <button type="button" onClick={onRetry} className="font-medium text-foreground underline underline-offset-2">
          Try again
        </button>
      </div>
    )
  }
  const text = !hasAny
    ? 'Nothing yet. New layoffs in your region, jobs your member companies post, sign-ups, campaign milestones and new funding show up here as they happen.'
    : filter === 'action'
      ? 'Nothing needs you right now.'
      : 'Nothing of this kind in the last while. Try All.'
  return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">{text}</p>
}
