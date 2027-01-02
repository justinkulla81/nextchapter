'use client'

import Link from 'next/link'
import { useState } from 'react'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { tickCoachItem } from '@/app/dashboard/coach-actions'
import type { CoachList, ListItem } from '@/lib/weekly-coach/list-compose'
import { coachLink } from './CoachCard'
import { InterviewQuestion } from './InterviewQuestion'

const TABS = [['today', 'Today'], ['week', 'This week'], ['waiting', 'Waiting on others']] as const
type Tab = (typeof TABS)[number][0]
const EMPTY: Record<Tab, string> = {
  today: 'Nothing waiting on you today.',
  week: 'Nothing else due this week.',
  waiting: 'You’re not waiting on anyone. Applications you send show up here.',
}

export function CoachListCard({ list }: { list: CoachList }) {
  const [tab, setTab] = useState<Tab>(list.today.length || !list.week.length ? 'today' : 'week')
  const [ticked, setTicked] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const toggle = async (item: ListItem) => {
    const on = !ticked.includes(item.key)
    const set = (v: boolean) => setTicked((x) => (v ? [...x, item.key] : x.filter((k) => k !== item.key)))
    set(on)
    setFailed(false)
    const r = await tickCoachItem(item.key, on).catch(() => ({ ok: false }))
    if (!r.ok) { set(!on); setFailed(true) }
  }
  return (
    <section aria-labelledby="coach-list" className="space-y-4 rounded-2xl border border-border bg-white p-5 sm:p-7">
      <h2 id="coach-list" className="font-display text-xl font-semibold text-ink">Your list</h2>
      <div className="flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); posthog.capture('coach_list_tab_opened', { tab: k, count: list[k].length }) }} className={cn('min-h-11 rounded-full border px-4 text-sm font-medium', tab === k ? 'border-ink bg-ink text-white' : 'border-border bg-white text-ink hover:bg-muted')}>
            {label}{list[k].length ? ` (${list[k].length})` : ''}
          </button>
        ))}
      </div>
      {list[tab].length === 0 ? <p className="text-base text-muted-foreground">{EMPTY[tab]}</p> : (
        <ul className="divide-y divide-border">
          {list[tab].map((item) => {
            const on = ticked.includes(item.key)
            if (item.askEventId) return <li key={item.key} className="py-3"><InterviewQuestion eventId={item.askEventId} fact={item.fact} /></li>
            const words = (
              <span className="min-w-0 flex-1">
                <span className={cn('block text-base font-semibold text-ink', on && 'line-through opacity-60')}>{item.title}</span>
                <span className="block text-sm text-muted-foreground">{item.fact}</span>
              </span>
            )
            const opened = () => posthog.capture('coach_list_item_opened', { itemKind: item.key.split(':')[0], itemKey: item.key })
            return (
              <li key={item.key} className="flex flex-wrap items-start gap-3 py-3">
                {tab === 'waiting' ? words : (
                  <label className="flex min-w-0 flex-1 cursor-pointer gap-3">
                    <input type="checkbox" checked={on} onChange={() => toggle(item)} className="mt-1 size-5 shrink-0 accent-brand" />
                    {words}
                  </label>
                )}
                {item.href && !on && (item.external
                  ? <a href={item.href} target="_blank" rel="noopener noreferrer" onClick={opened} className={cn(coachLink, 'py-1')}>Write<span className="sr-only">: {item.title}</span></a>
                  : <Link href={item.href} onClick={opened} className={cn(coachLink, 'py-1')}>Open<span className="sr-only">: {item.title}</span></Link>)}
              </li>
            )
          })}
        </ul>
      )}
      {failed && <p role="alert" className="text-sm text-destructive">That didn’t save. Try again.</p>}
    </section>
  )
}
