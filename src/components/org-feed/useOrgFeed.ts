'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { OrgFeedItem } from '@/lib/notifications/org-feed-kinds'

// The live half of the bell and the feed: asks /i/<slug>/notifications?after=<cursor> every 3 minutes while the tab is visible,
// and right away when the tab becomes visible again, and merges what is new on top. One indexed read a poll on the server; most
// polls return nothing. (Owner, 2026-12-21: every 3 minutes, not every 50 seconds, to keep the function and database cost down.)

/** How often an open, visible tab asks for new items. */
export const FEED_POLL_MS = 3 * 60_000

export type FeedStatus = 'loading' | 'live' | 'error' | 'offline'

export interface OrgFeedState {
  items: OrgFeedItem[]
  unread: number
  status: FeedStatus
  /** When the last poll answered. */
  updatedAt: Date | null
  /** Items that arrived by a poll, for the slide-in highlight. Cleared a few seconds after. */
  fresh: Set<string>
  available: boolean
}

const newest = (items: OrgFeedItem[]) => items.reduce<string | null>((m, i) => (!m || i.createdAt > m ? i.createdAt : m), null)

export function useOrgFeed(slug: string, initial?: { items: OrgFeedItem[]; unread: number; available: boolean } | null, live = true) {
  const [state, setState] = useState<OrgFeedState>(() => ({
    items: initial?.items ?? [],
    unread: initial?.unread ?? 0,
    status: initial ? 'live' : 'loading',
    updatedAt: initial ? new Date() : null,
    fresh: new Set(),
    available: initial?.available ?? true,
  }))
  const cursor = useRef<string | null>(initial ? newest(initial.items) ?? new Date().toISOString() : null)
  const endpoint = `/i/${encodeURIComponent(slug)}/notifications`

  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint, { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { items: OrgFeedItem[]; unread: number; available: boolean; now: string }
      cursor.current = newest(data.items) ?? data.now
      setState((s) => ({ ...s, items: data.items, unread: data.unread, available: data.available, status: 'live', updatedAt: new Date() }))
    } catch {
      setState((s) => ({ ...s, status: 'error' }))
    }
  }, [endpoint])

  const poll = useCallback(async () => {
    if (!cursor.current) return load()
    try {
      const res = await fetch(`${endpoint}?after=${encodeURIComponent(cursor.current)}`, { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { items: OrgFeedItem[]; available: boolean; now: string }
      if (data.items.length) cursor.current = newest(data.items)
      setState((s) => {
        const known = new Set(s.items.map((i) => i.id))
        const added = data.items.filter((i) => !known.has(i.id)).reverse()
        return {
          ...s,
          items: added.length ? [...added, ...s.items] : s.items,
          unread: s.unread + added.filter((i) => i.unread).length,
          fresh: added.length ? new Set([...s.fresh, ...added.map((i) => i.id)]) : s.fresh,
          available: data.available,
          status: 'live',
          updatedAt: new Date(),
        }
      })
    } catch {
      setState((s) => ({ ...s, status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error' }))
    }
  }, [endpoint, load])

  useEffect(() => {
    if (!live) return
    // The first load runs on the next tick (not inside the effect body), so the effect only subscribes.
    const first = initial ? null : setTimeout(() => void load(), 0)
    let timer: ReturnType<typeof setInterval> | null = null
    const start = () => {
      if (timer) return
      timer = setInterval(() => void poll(), FEED_POLL_MS)
    }
    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void poll() // catch up at once on coming back
        start()
      } else stop()
    }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      if (first) clearTimeout(first)
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poll, load, live])

  // The highlight fades after 6 seconds.
  useEffect(() => {
    if (!state.fresh.size) return
    const t = setTimeout(() => setState((s) => ({ ...s, fresh: new Set() })), 6000)
    return () => clearTimeout(t)
  }, [state.fresh])

  const markAllReadLocal = useCallback(() => setState((s) => ({ ...s, unread: 0, items: s.items.map((i) => ({ ...i, unread: false })) })), [])
  const markReadLocal = useCallback((id: string) => setState((s) => {
    const it = s.items.find((i) => i.id === id)
    if (!it?.unread) return s
    return { ...s, unread: Math.max(0, s.unread - 1), items: s.items.map((i) => (i.id === id ? { ...i, unread: false } : i)) }
  }), [])
  const dismissLocal = useCallback((id: string) => setState((s) => {
    const it = s.items.find((i) => i.id === id)
    return { ...s, unread: it?.unread ? Math.max(0, s.unread - 1) : s.unread, items: s.items.filter((i) => i.id !== id) }
  }), [])
  const restoreLocal = useCallback((item: OrgFeedItem) => setState((s) => ({ ...s, unread: item.unread ? s.unread + 1 : s.unread, items: [...s.items, item].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) })), [])

  return { ...state, retry: load, markAllReadLocal, markReadLocal, dismissLocal, restoreLocal }
}
