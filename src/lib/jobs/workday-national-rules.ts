// The national Workday feed's pure rules (no database, no network). The job is src/lib/jobs/workday-national-feed.ts.

/** Workday's job search answers at most this many results for one query. */
export const WORKDAY_SEARCH_CAP = 2000
export const WORKDAY_PAGE = 20
/** Boards are split into this many groups; a run reads one group, so each board is read every WORKDAY_GROUPS hours. */
export const WORKDAY_GROUPS = 8
export const WORKDAY_LIST_BUDGET_MS = 170_000
export const WORKDAY_TOTAL_BUDGET_MS = 265_000
export const WORKDAY_MAX_NEW_PER_RUN = 450

export interface WorkdayFacetValue { id?: string; descriptor?: string; count?: number; facetParameter?: string; values?: WorkdayFacetValue[] }
export interface WorkdayFacet { facetParameter?: string; descriptor?: string; values?: WorkdayFacetValue[] }

/** Every facet of a list answer, nested groups (locationMainGroup -> locations) flattened. */
export function flatFacets(facets: readonly WorkdayFacet[] | undefined): { param: string; values: { id: string; descriptor: string; count: number }[] }[] {
  const out: { param: string; values: { id: string; descriptor: string; count: number }[] }[] = []
  const walk = (param: string | undefined, values: readonly WorkdayFacetValue[] | undefined) => {
    const leaf = (values ?? []).filter((v) => v.id && typeof v.count === 'number').map((v) => ({ id: v.id!, descriptor: v.descriptor ?? '', count: v.count! }))
    if (param && leaf.length) out.push({ param, values: leaf })
    for (const v of values ?? []) if (v.facetParameter && v.values) walk(v.facetParameter, v.values)
  }
  for (const f of facets ?? []) walk(f.facetParameter, f.values)
  return out
}

const US_NAME = /^(united states( of america)?|usa|us)$/i

/** The facet that narrows a site to its US jobs, when the site has a country facet. */
export function usFacet(facets: readonly WorkdayFacet[] | undefined): { param: string; id: string } | null {
  for (const f of flatFacets(facets)) {
    const us = f.values.find((v) => US_NAME.test(v.descriptor.trim()))
    if (us && f.values.length > 1) return { param: f.param, id: us.id }
  }
  return null
}

/**
 * How to read a site over the search cap: the values of one facet, each under the cap, that together hold (nearly) every job.
 * null when no facet splits it; the site is then read to the cap only.
 */
export function splitFacet(facets: readonly WorkdayFacet[] | undefined, total: number, skip: string | null = null): { param: string; ids: string[] } | null {
  let best: { param: string; ids: string[]; covered: number } | null = null
  for (const f of flatFacets(facets)) {
    if (f.param === skip) continue
    if (f.values.some((v) => v.count > WORKDAY_SEARCH_CAP)) continue
    const covered = f.values.reduce((s, v) => s + v.count, 0)
    if (covered < total * 0.95) continue
    // Fewest values = fewest extra first-page requests; a facet whose values overlap (a job in two categories) costs a little more.
    if (!best || f.values.length < best.ids.length) best = { param: f.param, ids: f.values.map((v) => v.id), covered }
  }
  return best ? { param: best.param, ids: best.ids } : null
}

export function boardsForRun<T>(boards: readonly T[], now: Date): T[] {
  const slot = now.getUTCHours() % WORKDAY_GROUPS
  return boards.filter((_, i) => i % WORKDAY_GROUPS === slot)
}
