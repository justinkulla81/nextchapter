'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import {
  BOARD_KINDS,
  BOARD_LEVELS,
  BOARD_MIN_PAY,
  BOARD_POSTED,
  BOARD_TOGGLES,
  BOARD_WORK,
  activeChips,
  boardQuery,
  filterSummary,
  isFiltered,
  savedSearchQuery,
  type BoardFacets,
  type BoardFilter,
} from '@/lib/regions/region-board'
import { BOARD_ROLES, type BoardRole } from '@/lib/regions/board-roles'
import { cn } from '@/lib/utils'

const n = (v: number | undefined) => (v ?? 0).toLocaleString('en-US')
const control = 'h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-navy focus-visible:outline-none'
const pill = (on: boolean) =>
  cn(
    'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 focus-visible:outline-none',
    on ? 'border-navy bg-navy text-white' : 'border-border bg-white text-navy hover:bg-muted',
  )

/**
 * The region board's filters. Every choice is a link-like change: it opens the filtered address at once (so any mix of filters is a
 * shareable URL), and the count beside a choice is what choosing it shows, worked out from the board's one snapshot.
 *   - Two to four choices are adjacent buttons (kind, level, work arrangement, posted within, the yes/no toggles, sort).
 *   - Five or more are dropdowns (county, industry, minimum pay, the metro to compare pay with).
 *   - Role quick picks (a region's target roles, read from titles) sit under the kind row, in view on a phone too, so a campaign
 *     link (?role=engineering) lands on one.
 *   - Active filters show as removable chips with one "Clear all"; with a filter set, "Email me new jobs for this search" saves it.
 *   - On a phone the filters open in a full-screen drawer behind a "Filters" button; the keyword search and kind stay in view.
 */
export function RegionBoardFilters({ region, basePath, filter, facets, counties, industries, internships = true, roles = [], metros, alertsPath, embed = false }: {
  region: string
  basePath: string
  filter: BoardFilter
  facets: BoardFacets
  counties: { fips: string; name: string; state: string }[]
  /** The industries to offer (boardChoices: those with enough jobs in the region). */
  industries: { slug: string; label: string }[]
  /** Whether to offer the Internships kind (boardChoices: only when the region has enough). */
  internships?: boolean
  /** The role quick picks the region offers (RegionConfig.rolePicks); none hides the row. */
  roles?: BoardRole[]
  /** Metros to compare pay with; omitted hides the control. */
  metros?: { code: string; name: string }[]
  /** The region's alerts page, for "Email me new jobs for this search"; omitted hides it. */
  alertsPath?: string
  embed?: boolean
}) {
  const router = useRouter()
  const posthog = usePostHog()
  const [pending, start] = useTransition()
  const [drawer, setDrawer] = useState(false)
  const [q, setQ] = useState(filter.q)
  const drawerRef = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  // A new address (a chip removed, Clear all, the back button) brings its own keyword into the box.
  const [shownQ, setShownQ] = useState(filter.q)
  if (shownQ !== filter.q) {
    setShownQ(filter.q)
    setQ(filter.q)
  }
  useEffect(() => {
    if (!drawer) return
    drawerRef.current?.querySelector<HTMLElement>('button, select, input')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawer(false)
        opener.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    // The page behind the drawer stays put while it is open.
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [drawer])

  const go = (next: Partial<BoardFilter>, changed: string) => {
    const f: BoardFilter = { ...filter, ...next, page: 1 }
    posthog?.capture('region_board_filtered', { region, changed, filters: filterSummary(f), embed })
    if (changed === 'sort' && f.sort === 'fit') posthog?.capture('region_board_fit_sorted', { region, embed })
    if (changed === 'role') posthog?.capture('region_board_role_picked', { region, role: next.role ?? null, unpicked: filter.role, filters: filterSummary(f), embed })
    if (changed === 'from') posthog?.capture('region_board_pay_compare_set', { region, from: f.from, embed })
    start(() => router.push(`${basePath}${boardQuery(f)}`, { scroll: false }))
  }
  const clearAll = () => {
    posthog?.capture('region_board_filters_cleared', { region, filters: filterSummary(filter), embed })
    start(() => router.push(`${basePath}${boardQuery({ sort: filter.sort, from: filter.from })}`, { scroll: false }))
  }
  const chips = activeChips(filter, { counties, industries })
  const activeCount = chips.filter((c) => c.key !== 'q' && c.key !== 'kind' && c.key !== 'role').length
  const saved = savedSearchQuery(filter)

  const panel = (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm font-medium text-ink">
          County
          <select className={cn(control, 'mt-1')} value={filter.county ?? ''} onChange={(e) => go({ county: e.target.value || null }, 'county')}>
            <option value="">All {counties.length} counties</option>
            {counties.map((c) => (
              <option key={c.fips} value={c.fips}>
                {c.name}, {c.state} ({n(facets.counties[c.fips])})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Industry
          <select className={cn(control, 'mt-1')} value={filter.industry ?? ''} onChange={(e) => go({ industry: e.target.value || null }, 'industry')}>
            <option value="">All industries</option>
            {industries.map((i) => (
              <option key={i.slug} value={i.slug}>
                {i.label} ({n(facets.industries[i.slug])})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Minimum pay{' '}
          <span className="font-normal text-muted-foreground">
            (of the {n(facets.payStated)} {facets.payStated === 1 ? 'job that states' : 'jobs that state'} pay)
          </span>
          <select className={cn(control, 'mt-1')} value={filter.minPay ?? ''} onChange={(e) => go({ minPay: e.target.value ? Number(e.target.value) : null }, 'minPay')}>
            <option value="">Any pay</option>
            {BOARD_MIN_PAY.map((m) => (
              <option key={m} value={m}>
                ${m / 1000}k+ a year ({n(facets.minPay[m])})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
      <ButtonGroup label="Level" note="Click again to show every level.">
        {BOARD_LEVELS.map((l) => (
          <button key={l.key} type="button" aria-pressed={filter.level === l.key} onClick={() => go({ level: filter.level === l.key ? null : l.key }, 'level')} className={pill(filter.level === l.key)}>
            {l.label} <Count v={facets.levels[l.key]} />
          </button>
        ))}
      </ButtonGroup>

      <ButtonGroup label="Where you work">
        {BOARD_WORK.map((w) => (
          <button key={w.key} type="button" aria-pressed={filter.work === w.key} onClick={() => go({ work: filter.work === w.key ? null : w.key }, 'work')} className={pill(filter.work === w.key)}>
            {w.label} <Count v={facets.work[w.key]} />
          </button>
        ))}
      </ButtonGroup>

      <ButtonGroup label="Posted">
        {BOARD_POSTED.map((p) => (
          <button key={p.key} type="button" aria-pressed={filter.posted === p.key} onClick={() => go({ posted: p.key }, 'posted')} className={pill(filter.posted === p.key)}>
            {p.label} <Count v={facets.posted[p.key]} />
          </button>
        ))}
      </ButtonGroup>

      {/* A toggle no job here has is left out (it could only empty the list), unless it is already on. */}
      <ButtonGroup label="Only show">
        {BOARD_TOGGLES.filter((t) => filter[t.key] || facets.toggles[t.key] > 0).map((t) => (
          <button key={t.key} type="button" aria-pressed={filter[t.key]} onClick={() => go({ [t.key]: !filter[t.key] }, t.key)} className={pill(filter[t.key])}>
            {t.label} <Count v={facets.toggles[t.key]} />
          </button>
        ))}
      </ButtonGroup>

      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {!embed && (
          <ButtonGroup label="Sort">
            <button type="button" aria-pressed={filter.sort === 'new'} onClick={() => go({ sort: 'new' }, 'sort')} className={pill(filter.sort === 'new')}>
              Newest
            </button>
            <button type="button" aria-pressed={filter.sort === 'fit'} onClick={() => go({ sort: 'fit' }, 'sort')} className={pill(filter.sort === 'fit')}>
              Best fit for me
            </button>
          </ButtonGroup>
        )}
        {metros && metros.length > 0 && (
          <label className="block text-sm font-medium text-ink">
            Compare pay to where you live
            <select className={cn(control, 'mt-1')} value={filter.from ?? ''} onChange={(e) => go({ from: e.target.value || null }, 'from')}>
              <option value="">Don’t compare</option>
              {metros.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  )

  return (
    <div className={cn('space-y-4', pending && 'cursor-wait')} aria-busy={pending}>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          go({ q: q.replace(/\s+/g, ' ').trim().slice(0, 60) }, 'q')
        }}
      >
        <label className="sr-only" htmlFor={`board-q-${region}`}>
          Job title or employer
        </label>
        <input
          id={`board-q-${region}`}
          type="search"
          value={q}
          maxLength={60}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Job title or employer"
          className={cn(control, 'flex-1')}
        />
        <button type="submit" className={cn('inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 focus-visible:outline-none', pending && 'cursor-wait')}>
          Search
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Kind of job" className="flex flex-wrap gap-2">
          {/* A kind with no jobs is left out (a zero Internships choice leads nowhere), and Internships when the region has too few
              to be worth a tab, unless it is the one chosen. */}
          {BOARD_KINDS.filter((k) => k.kind === 'all' || filter.kind === k.kind || ((k.kind !== 'internships' || internships) && (facets.kinds[k.kind] ?? 0) > 0)).map((k) => (
            <button key={k.kind} type="button" aria-pressed={filter.kind === k.kind} onClick={() => go({ kind: k.kind }, 'kind')} className={pill(filter.kind === k.kind)}>
              {k.label} <Count v={facets.kinds[k.kind]} />
            </button>
          ))}
        </div>
        <button
          ref={opener}
          type="button"
          aria-expanded={drawer}
          aria-controls={`board-filters-${region}`}
          onClick={() => {
            setDrawer(true)
            posthog?.capture('region_board_filter_drawer_opened', { region, embed })
          }}
          className={cn(pill(activeCount > 0), 'sm:hidden')}
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ''}
        </button>
      </div>

      {roles.length > 0 && (
        <ButtonGroup label="Roles" note="Click again to show every role.">
          {BOARD_ROLES.filter((r) => roles.includes(r.key)).map((r) => (
            <button key={r.key} type="button" aria-pressed={filter.role === r.key} onClick={() => go({ role: filter.role === r.key ? null : r.key }, 'role')} className={pill(filter.role === r.key)}>
              {r.label} <Count v={facets.roles[r.key]} />
            </button>
          ))}
        </ButtonGroup>
      )}

      {/* Desktop: the filters in the page. Phone: the same filters in a full-screen drawer. */}
      <div
        id={`board-filters-${region}`}
        ref={drawerRef}
        role={drawer ? 'dialog' : undefined}
        aria-modal={drawer || undefined}
        aria-label={drawer ? 'Filters' : undefined}
        className={cn(drawer ? 'fixed inset-0 z-50 flex h-dvh flex-col bg-white sm:static sm:block sm:h-auto' : 'hidden sm:block', pending && 'opacity-70')}
      >
        {drawer && (
          <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:hidden">
            <p className="text-base font-semibold text-ink">Filters</p>
            <button type="button" onClick={() => { setDrawer(false); opener.current?.focus() }} className="min-h-11 px-2 text-sm font-semibold text-navy underline underline-offset-4">
              Close
            </button>
          </div>
        )}
        <div className={cn(drawer && 'flex-1 overflow-y-auto px-4 py-4 sm:p-0')}>{panel}</div>
        {drawer && (
          <div className="border-t border-border px-4 py-3 sm:hidden">
            <button type="button" onClick={() => { setDrawer(false); opener.current?.focus() }} className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-brand text-sm font-semibold text-white">
              {pending ? 'Updating…' : `Show ${n(facets.kinds[filter.kind])} jobs`}
            </button>
          </div>
        )}
      </div>

      {(chips.length > 0 || (alertsPath && isFiltered(filter))) && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => go(c.without, `remove_${c.key}`)}
              aria-label={`Remove filter: ${c.label}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-ink hover:bg-border focus-visible:ring-2 focus-visible:ring-navy focus-visible:outline-none"
            >
              {c.label} <span aria-hidden="true">×</span>
            </button>
          ))}
          {chips.length > 1 && (
            <button type="button" onClick={clearAll} className="min-h-9 px-1 text-sm font-semibold text-navy underline underline-offset-4">
              Clear all
            </button>
          )}
          {alertsPath && saved && (
            <a
              href={`${alertsPath}?search=${encodeURIComponent(saved)}`}
              target={embed ? '_blank' : undefined}
              rel={embed ? 'noopener' : undefined}
              onClick={() => posthog?.capture('region_board_search_saved', { region, filters: filterSummary(filter), embed })}
              className="ml-auto min-h-9 text-sm font-semibold text-navy underline underline-offset-4"
            >
              Email me new jobs for this search
            </a>
          )}
        </div>
      )}
    </div>
  )
}

function Count({ v }: { v: number | undefined }) {
  return <span className="ml-1.5 font-normal tabular-nums opacity-80">{n(v)}</span>
}

function ButtonGroup({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-sm font-medium text-ink">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
      {note && <p className="sr-only">{note}</p>}
    </div>
  )
}
