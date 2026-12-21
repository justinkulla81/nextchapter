'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { cn } from '@/lib/utils'

// The fractional-work list. The server renders it in the page's order, so search engines and readers without JavaScript get the
// full ranked list; the order buttons and the profession menu re-sort and filter it in the browser.

export interface FractionalRow {
  slug: string
  href: string
  name: string
  kind: string
  signupUrl: string
  pay: string
  payHigh: number | null
  payLow: number | null
  rating: string
  stars: number | null
  reviews: number
  rated: boolean
  professions: { key: string; label: string }[]
  countries: string
  vetting: string
  summary: string
}

type Order = 'rated' | 'pay' | 'name'
const ORDERS: { key: Order; label: string }[] = [
  { key: 'rated', label: 'Highest rated' },
  { key: 'pay', label: 'Most pay' },
  { key: 'name', label: 'A to Z' },
]

const top = (r: FractionalRow) => r.payHigh ?? r.payLow

function sortRows(rows: FractionalRow[], order: Order): FractionalRow[] {
  const byPay = (a: FractionalRow, b: FractionalRow) => {
    const x = top(a), y = top(b)
    if (x == null || y == null) return x == null && y == null ? a.name.localeCompare(b.name) : x == null ? 1 : -1
    return y - x || (b.payLow ?? 0) - (a.payLow ?? 0) || a.name.localeCompare(b.name)
  }
  if (order === 'name') return [...rows].sort((a, b) => a.name.localeCompare(b.name))
  if (order === 'pay') return [...rows].sort(byPay)
  return [...rows].sort((a, b) => (a.rated !== b.rated ? (a.rated ? -1 : 1) : a.rated ? (b.stars! - a.stars!) || b.reviews - a.reviews : byPay(a, b)))
}

export function FractionalList({ rows, initialOrder = 'rated', professions, profession, placement }: {
  rows: FractionalRow[]
  initialOrder?: Order
  /** The profession menu's choices; leave out on a page that is already one profession's list. */
  professions?: { key: string; label: string }[]
  /** The page's own profession, for the events. */
  profession?: string
  placement: string
}) {
  const [order, setOrder] = useState<Order>(initialOrder)
  const [only, setOnly] = useState('')
  const shown = useMemo(() => sortRows(only ? rows.filter((r) => r.professions.some((p) => p.key === only)) : rows, order), [rows, order, only])

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <div role="group" aria-label="Order the list" className="inline-flex rounded-full border border-border bg-white p-1">
          {ORDERS.map((o) => (
            <button
              key={o.key}
              type="button"
              aria-pressed={order === o.key}
              onClick={() => { setOrder(o.key); posthog.capture('fractional_list_sorted', { order: o.key, profession: profession ?? (only || null), placement }) }}
              className={cn('rounded-full px-4 py-1.5 text-sm font-medium', order === o.key ? 'bg-navy text-white' : 'text-navy hover:bg-off-white')}
            >
              {o.label}
            </button>
          ))}
        </div>
        {professions && (
          <label className="flex items-center gap-2 text-sm text-navy">
            <span>Your profession</span>
            <select
              value={only}
              onChange={(e) => { setOnly(e.target.value); posthog.capture('fractional_list_filtered', { profession: e.target.value || null, order, placement }) }}
              className="rounded-lg border border-border bg-white px-3 py-1.5 text-sm"
            >
              <option value="">Every profession</option>
              {professions.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {order === 'rated' ? 'Ordered by Trustpilot rating; platforms with too few reviews to rank come after, by pay.' : order === 'pay' ? 'Ordered by the highest hourly rate the platform publishes; platforms that publish none come last.' : 'In alphabetical order.'} {shown.length} platforms.
      </p>
      <ol className="mt-4 space-y-3">
        {shown.map((r, i) => (
          <li key={r.slug} className="rounded-2xl border border-border bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="text-lg font-semibold text-navy">
                <span className="mr-2 tabular-nums text-muted-foreground">{i + 1}.</span>
                <Link prefetch={false} href={r.href} className="hover:underline">{r.name}</Link>
                <span className="ml-2 align-middle text-xs font-medium uppercase tracking-wide text-muted-foreground">{r.kind}</span>
              </h3>
              <TrackedLink
                href={r.signupUrl}
                event="fractional_platform_signup_clicked"
                properties={{ platform: r.slug, profession: profession ?? (only || null), order, rank: i + 1, placement }}
                rel="nofollow"
                className="text-sm font-semibold text-brand underline underline-offset-4"
              >
                Apply on {r.name}
              </TrackedLink>
            </div>
            <p className="mt-2 text-sm text-foreground">{r.summary}</p>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Pay</dt><dd className="font-medium text-navy">{r.pay}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Trustpilot</dt><dd className="font-medium text-navy">{r.rating}{r.stars != null && !r.rated ? ' (too few to rank)' : ''}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Where</dt><dd className="text-navy">{r.countries}</dd></div>
              <div><dt className="text-xs text-muted-foreground">To get in</dt><dd className="text-navy">{r.vetting}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">For {r.professions.map((p) => p.label.toLowerCase()).join(', ')}</p>
          </li>
        ))}
      </ol>
      {shown.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No platform on this list takes that profession yet. Choose another, or pick Every profession.</p>}
    </div>
  )
}
