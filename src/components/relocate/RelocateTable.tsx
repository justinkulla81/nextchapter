'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { costLabel } from '@/lib/relocate/score'
import type { ProgramStatus } from '@/lib/relocate/programs'

// The sortable cities-that-pay-you-to-move table. The server renders it in score order, so search engines and readers without
// JavaScript get the full ranked list; a column header re-sorts it in the browser.

export interface RelocateRow {
  slug: string
  href: string
  rank: number
  score: number
  place: string
  st: string
  size: string
  population: number | null
  program: string
  status: string
  statusKey: ProgramStatus
  money: number
  moneyLabel: string
  /** Every perk the program lists; a no-cash program's offer as one line. */
  perks: string[]
  who: string
  openings: number | null
  per1k: number | null
  topJobs: string
  industries: string
  flexShare: number | null
  rpp: number | null
  similar: string
}

type Key = 'score' | 'place' | 'money' | 'openings' | 'flexShare' | 'rpp' | 'population'
const COLS: { key: Key; label: string; numeric: boolean; lowFirst?: boolean }[] = [
  { key: 'score', label: 'Score', numeric: true },
  { key: 'place', label: 'Place', numeric: false },
  { key: 'money', label: 'Money to move', numeric: true },
  { key: 'openings', label: 'Open jobs', numeric: true },
  { key: 'flexShare', label: 'Remote or hybrid', numeric: true },
  { key: 'rpp', label: 'Cost of living', numeric: true, lowFirst: true },
  { key: 'population', label: 'Population', numeric: true },
]

const nf = (n: number) => n.toLocaleString('en-US')
const STATUS_STYLE = { open: 'bg-green-50 text-green-800', active: 'bg-blue-50 text-blue-900', waitlist: 'bg-amber-50 text-amber-900', unconfirmed: 'bg-off-white text-muted-foreground', closed: 'bg-red-50 text-red-800' } as const

export function RelocateTable({ rows }: { rows: RelocateRow[] }) {
  const [sort, setSort] = useState<{ key: Key; dir: 'asc' | 'desc' }>({ key: 'score', dir: 'desc' })
  const sorted = useMemo(() => {
    const val = (r: RelocateRow): number | string | null => (sort.key === 'place' ? r.place : sort.key === 'openings' ? r.openings : r[sort.key])
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b)
      // Places without the figure go last, whichever way the column is sorted.
      if (x == null && y == null) return a.rank - b.rank
      if (x == null) return 1
      if (y == null) return -1
      const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)
      return (sort.dir === 'asc' ? c : -c) || a.rank - b.rank
    })
  }, [rows, sort])

  function sortBy(col: (typeof COLS)[number]) {
    const dir = sort.key === col.key ? (sort.dir === 'asc' ? 'desc' : 'asc') : col.numeric && !col.lowFirst ? 'desc' : 'asc'
    setSort({ key: col.key, dir })
    posthog.capture('relocate_list_sorted', { column: col.key, direction: dir })
  }

  const header = (col: (typeof COLS)[number], className?: string) => {
    const active = sort.key === col.key
    return (
      <th key={col.key} scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn('px-3 py-2 font-medium', className)}>
        <button type="button" onClick={() => sortBy(col)} className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2', active && 'text-navy')}>
          {col.label}
          <span aria-hidden className="text-xs">{active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
          <span className="sr-only">{active ? `, sorted ${sort.dir === 'asc' ? 'low to high' : 'high to low'}` : ', sort'}</span>
        </button>
      </th>
    )
  }

  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-white">
      <table className="w-full min-w-[1300px] text-left text-sm">
        <caption className="sr-only">Places that pay people to move there, with their jobs, costs and score. Select a column heading to sort.</caption>
        <thead className="bg-off-white text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">#</th>
            {header(COLS[1])}
            {header(COLS[0])}
            {header(COLS[2])}
            <th scope="col" className="px-3 py-2 font-medium">Who it is for</th>
            {header(COLS[3])}
            <th scope="col" className="px-3 py-2 font-medium">Most common jobs</th>
            <th scope="col" className="px-3 py-2 font-medium">Major industries</th>
            {header(COLS[4])}
            {header(COLS[5])}
            {header(COLS[6])}
            <th scope="col" className="px-3 py-2 font-medium">Similar to</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.slug} className="border-t border-border align-top">
              <td className="px-3 py-3 tabular-nums text-muted-foreground">{r.rank}</td>
              <td className="min-w-48 px-3 py-3">
                <Link prefetch={false} href={r.href} onClick={() => posthog.capture('relocate_place_opened', { slug: r.slug, rank: r.rank, from: 'list' })} className="font-semibold text-brand underline underline-offset-4">
                  {r.place}, {r.st}
                </Link>
                <span className="mt-0.5 block text-xs text-muted-foreground">{r.program}</span>
                <span className={cn('mt-1 inline-block rounded-full px-2 py-0.5 text-xs', STATUS_STYLE[r.statusKey])}>{r.status}</span>
              </td>
              <td className="px-3 py-3 text-lg font-semibold tabular-nums text-navy">{r.score}</td>
              <td className="min-w-44 px-3 py-3">
                <span className="font-medium tabular-nums text-navy">{r.moneyLabel}</span>
                {r.perks.length > 0 && (
                  <details className="mt-1 text-xs" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) posthog.capture('relocate_perks_opened', { slug: r.slug, perks: r.perks.length }) }}>
                    <summary className="cursor-pointer text-brand underline underline-offset-2">{r.perks.length === 1 ? 'What it offers' : `All ${r.perks.length} perks`}</summary>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{r.perks.map((k) => <li key={k}>{k}</li>)}</ul>
                  </details>
                )}
              </td>
              <td className="min-w-36 px-3 py-3">{r.who}</td>
              <td className="px-3 py-3 tabular-nums">
                {r.openings != null ? nf(r.openings) : 'Not yet counted'}
                {r.per1k != null && <span className="block text-xs text-muted-foreground">{r.per1k.toFixed(1)} per 1,000 residents</span>}
              </td>
              <td className="px-3 py-3">{r.topJobs || 'Too few to say'}</td>
              <td className="px-3 py-3">{r.industries || 'Not known'}</td>
              <td className="px-3 py-3 tabular-nums">{r.flexShare != null ? `${Math.round(r.flexShare * 100)}%` : 'Too few to say'}</td>
              <td className="px-3 py-3">{costLabel(r.rpp)}</td>
              <td className="px-3 py-3 tabular-nums">
                {r.population != null ? nf(r.population) : 'Not known'}
                <span className="block text-xs text-muted-foreground">{r.size}</span>
              </td>
              <td className="px-3 py-3">{r.similar || 'Not known'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
