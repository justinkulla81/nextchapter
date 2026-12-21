'use client'

import Link from 'next/link'
import { useMemo, useState, useTransition } from 'react'
import { posthog } from '@/lib/posthog/client'
import { Button } from '@/components/ui/button'
import { GroupHeading } from '@/components/admin/Collapsible'
import { CrmEmailCounts } from '@/components/admin/CrmEmailCounts'
import { cn } from '@/lib/utils'
import { TODAY_GROUPS, lastTouchLabel, whenLabel, type CheckLink, type TodayAction, type TodayGroup, type TodayItem } from '@/lib/crm/today'
import { actOnToday } from '@/app/support/admin/(portal)/crm/today-actions'

const ACTION_LABEL: Record<TodayAction, string> = { done: 'Done', snooze: 'Snooze a week', not_needed: 'Not needed' }
const PAST: Record<TodayAction, string> = { done: 'marked done', snooze: 'snoozed a week', not_needed: 'closed as not needed' }
/** Rows shown per group before "Show all". */
const FIRST = 15

/**
 * The CRM Today list: every open thing in one list, grouped Reply needed, Due, Follow up, and Overdue more than 30 days, with a
 * Check line of counts under it. Rows close one at a time or several at once; the old group closes in one click after a
 * confirmation. `preview` (the dev-preview mockup) changes nothing on the server.
 */
export function CrmTodayList({ items, checks, now, preview = false }: { items: TodayItem[]; checks: CheckLink[]; now: Date; preview?: boolean }) {
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<TodayGroup>>(new Set())
  const [confirmOld, setConfirmOld] = useState(false)
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [pending, start] = useTransition()

  const live = useMemo(() => items.filter((i) => !gone.has(i.key)), [items, gone])
  const byGroup = useMemo(() => {
    const m = new Map<TodayGroup, TodayItem[]>()
    for (const i of live) m.set(i.group, [...(m.get(i.group) ?? []), i])
    return m
  }, [live])

  const run = (rows: TodayItem[], action: TodayAction, source: 'row' | 'bulk' | 'old_group') => {
    if (!rows.length) return
    const keys = new Set(rows.map((r) => r.key))
    setGone((g) => new Set([...g, ...keys]))
    setSelected((s) => new Set([...s].filter((k) => !keys.has(k))))
    setStatus(null)
    start(async () => {
      try {
        if (!preview) await actOnToday(rows.map((r) => ({ kind: r.kind, id: r.id })), action)
        posthog.capture('crm_today_action', {
          action, source, count: rows.length,
          kinds: [...new Set(rows.map((r) => r.kind))], groups: [...new Set(rows.map((r) => r.group))],
          ...(rows.length === 1 ? { kind: rows[0].kind, recordId: rows[0].id } : {}),
        })
        setStatus({ tone: 'ok', text: rows.length === 1 ? `${rows[0].who.name}: ${PAST[action]}.` : `${rows.length} items ${PAST[action]}.` })
      } catch {
        setGone((g) => new Set([...g].filter((k) => !keys.has(k))))
        setStatus({ tone: 'error', text: `Could not save that, so nothing changed. Try again; if it keeps failing, open the record and change it there.` })
      }
    })
  }

  const selectedRows = live.filter((i) => selected.has(i.key))
  const toggle = (key: string) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const total = live.length

  return (
    <section className={cn('space-y-4', pending && 'cursor-wait [&_*]:cursor-wait')} aria-busy={pending}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <GroupHeading tone="action">Today · {total} {total === 1 ? 'thing' : 'things'} to clear</GroupHeading>
      </div>

      {status && (
        <p role="status" className={cn('rounded-lg px-3 py-2 text-sm', status.tone === 'ok' ? 'bg-muted' : 'bg-destructive/10 text-destructive')}>
          {status.text}
        </p>
      )}

      {selectedRows.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 shadow-sm">
          <span className="text-sm font-medium">{selectedRows.length} selected</span>
          {(['done', 'snooze', 'not_needed'] as const).map((a) => (
            <Button key={a} size="sm" variant="outline" disabled={pending} onClick={() => run(selectedRows, a, 'bulk')}>{ACTION_LABEL[a]}</Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}

      {total === 0 && <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">Nothing waiting on you. New replies, due to-dos and follow-ups show up here.</p>}

      {TODAY_GROUPS.map((g) => {
        const rows = byGroup.get(g.key) ?? []
        if (!rows.length) return null
        const shown = expanded.has(g.key) ? rows : rows.slice(0, FIRST)
        const allSelected = rows.every((r) => selected.has(r.key))
        return (
          <div key={g.key} className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox" className="h-4 w-4" checked={allSelected} aria-label={`Select all in ${g.title}`}
                  onChange={() => setSelected((s) => { const n = new Set(s); for (const r of rows) { if (allSelected) n.delete(r.key); else n.add(r.key) } return n })}
                />
                <h3 className="text-base font-semibold">{g.title} <span className="font-normal text-muted-foreground">{rows.length}</span></h3>
              </label>
              <span className="text-sm text-muted-foreground">{g.hint}</span>
              {g.key === 'old' && (
                confirmOld ? (
                  <span className="ml-auto flex items-center gap-2 text-sm">
                    Close all {rows.length} as not needed?
                    <Button size="sm" variant="destructive" onClick={() => { setConfirmOld(false); run(rows, 'not_needed', 'old_group') }}>Close {rows.length}</Button>
                    <Button size="sm" variant="ghost" autoFocus onClick={() => setConfirmOld(false)}>Keep them</Button>
                  </span>
                ) : (
                  <Button size="sm" variant="outline" className="ml-auto" disabled={pending} onClick={() => setConfirmOld(true)}>Close all {rows.length}…</Button>
                )
              )}
            </div>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {shown.map((r) => (
                <li key={r.key} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5">
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={selected.has(r.key)} onChange={() => toggle(r.key)} aria-label={`Select ${r.who.name}`} />
                  <div className="min-w-0 flex-1 basis-80">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link href={r.who.href} className="font-medium hover:underline">{r.who.name}</Link>
                      {r.who.org && <span className="text-sm text-muted-foreground">{r.who.org}</span>}
                      <span className={cn('text-xs', r.group === 'old' || r.group === 'due' ? 'text-orange' : 'text-muted-foreground')}>{whenLabel(r, now)}</span>
                    </div>
                    <p className="truncate text-sm">{r.why}</p>
                    <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                      <span>{lastTouchLabel(r.lastTouch, now)}</span>
                      {r.emails && <><span aria-hidden>·</span><CrmEmailCounts counts={r.emails} /></>}
                      {r.rank && <><span aria-hidden>·</span><span title={r.rank.why ? `Why: ${r.rank.why}` : undefined}>rank {Math.round(r.rank.score)}{r.rank.why ? `: ${r.rank.why}` : ''}</span></>}
                    </p>
                    {r.next && <p className="text-xs"><span className="text-muted-foreground">Next step:</span> {r.next}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {(['done', 'snooze', 'not_needed'] as const).map((a) => (
                      <Button key={a} size="sm" variant={a === 'done' ? 'outline' : 'ghost'} disabled={pending} onClick={() => run([r], a, 'row')}>{ACTION_LABEL[a]}</Button>
                    ))}
                    <Link href={r.who.href} className="rounded-md px-2 py-1 text-sm font-medium text-brand hover:underline">Open</Link>
                  </div>
                </li>
              ))}
            </ul>
            {rows.length > FIRST && (
              <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => setExpanded((e) => { const n = new Set(e); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n })}>
                {expanded.has(g.key) ? 'Show fewer' : `Show all ${rows.length}`}
              </button>
            )}
          </div>
        )
      })}

      {checks.some((c) => c.count > 0) && (
        <div className="space-y-1">
          <h3 className="text-base font-semibold">Check</h3>
          <ul className="flex flex-wrap gap-2">
            {checks.filter((c) => c.count > 0).map((c) => (
              <li key={c.href}>
                <Link href={c.href} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-foreground/40">
                  <span className="font-semibold">{c.count}</span> {c.label} →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
