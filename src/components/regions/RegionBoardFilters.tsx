'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { BOARD_KINDS, boardQuery, type BoardFacets, type BoardFilter } from '@/lib/regions/region-board'
import { cn } from '@/lib/utils'

/**
 * The board's three filters: county and industry as lists (12 and 13 choices, so a dropdown), and the kind of job as three adjacent
 * buttons. Each change opens the filtered address at once; the count beside each choice is what choosing it shows.
 */
export function RegionBoardFilters({ region, basePath, filter, facets, counties, industries, embed = false }: {
  region: string
  basePath: string
  filter: BoardFilter
  facets: BoardFacets
  counties: { fips: string; name: string; state: string }[]
  industries: { slug: string; label: string }[]
  embed?: boolean
}) {
  const router = useRouter()
  const posthog = usePostHog()
  const [pending, start] = useTransition()
  const go = (next: Partial<BoardFilter>, changed: 'county' | 'industry' | 'kind') => {
    const f = { ...filter, ...next, page: 1 }
    posthog?.capture('region_board_filtered', { region, changed, county: f.county, industry: f.industry, kind: f.kind, embed })
    start(() => router.push(`${basePath}${boardQuery(f)}`, { scroll: false }))
  }
  const select = 'h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-navy focus-visible:outline-none'
  return (
    <div className={cn('space-y-3', pending && 'cursor-wait opacity-70')} aria-busy={pending}>
      <div role="group" aria-label="Kind of job" className="flex flex-wrap gap-2">
        {BOARD_KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            aria-pressed={filter.kind === k.kind}
            onClick={() => go({ kind: k.kind }, 'kind')}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold',
              filter.kind === k.kind ? 'border-navy bg-navy text-white' : 'border-border bg-white text-navy hover:bg-muted',
              pending && 'cursor-wait',
            )}
          >
            {k.label} <span className="ml-1.5 font-normal tabular-nums opacity-80">{facets.kinds[k.kind].toLocaleString('en-US')}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          County
          <select className={cn(select, 'mt-1')} value={filter.county ?? ''} onChange={(e) => go({ county: e.target.value || null }, 'county')}>
            <option value="">All {counties.length} counties</option>
            {counties.map((c) => (
              <option key={c.fips} value={c.fips}>
                {c.name}, {c.state} ({(facets.counties[c.fips] ?? 0).toLocaleString('en-US')})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink">
          Industry
          <select className={cn(select, 'mt-1')} value={filter.industry ?? ''} onChange={(e) => go({ industry: e.target.value || null }, 'industry')}>
            <option value="">All industries</option>
            {industries.map((i) => (
              <option key={i.slug} value={i.slug}>
                {i.label} ({(facets.industries[i.slug] ?? 0).toLocaleString('en-US')})
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
