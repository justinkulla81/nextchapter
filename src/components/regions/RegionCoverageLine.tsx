'use client'

import { posthog } from '@/lib/posthog/client'

// A region board's coverage as jobs and named employers (src/lib/regions/region-coverage.ts), with the counting method behind a
// "How we count" disclosure. Never a percentage (owner, 2026-12-21).

export function RegionCoverageLine({ line, how, regionSlug, placement }: { line: string; how: string; regionSlug: string; placement: 'org_portal' | 'board_curation' | 'demo' }) {
  return (
    <div className="space-y-1">
      <p className="text-base font-medium">{line}</p>
      <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && posthog.capture('region_coverage_method_opened', { regionSlug, placement })}>
        <summary className="cursor-pointer text-xs font-medium text-primary">How we count</summary>
        <p className="mt-1 max-w-2xl text-xs text-muted-foreground">{how}</p>
      </details>
    </div>
  )
}
