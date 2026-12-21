// The national Oracle feed's pure rules (no database, no network). The job is src/lib/jobs/oracle-national-feed.ts.

/** Oracle's job list answers at most 200 rows a page. */
export const ORACLE_PAGE = 200
/** Sites are split into this many groups; a run reads one group, so each site is read every ORACLE_GROUPS hours. */
export const ORACLE_GROUPS = 6
export const ORACLE_LIST_BUDGET_MS = 150_000
export const ORACLE_TOTAL_BUDGET_MS = 265_000
export const ORACLE_MAX_NEW_PER_RUN = 450

export type OracleLocationFacet = { Id?: number | string; Name?: string; TotalCount?: number }

/** The site's "United States" location facet, when it has one: the list is then read for US jobs only. */
export function usLocationFacet(facets: readonly OracleLocationFacet[] | undefined): { id: string; count: number } | null {
  const us = (facets ?? []).find((f) => f.Id != null && /^(united states( of america)?|usa)$/i.test((f.Name ?? '').trim()))
  return us ? { id: String(us.Id), count: us.TotalCount ?? 0 } : null
}

/** The requisition id in an Oracle candidate-experience job link (/sites/<site>/job/<id>), whatever site code the link carries. */
export function oracleIdOf(url: string): string | null {
  const m = /\/hcmUI\/CandidateExperience\/[^/]+\/sites\/[^/]+\/job\/(\d+)/.exec(url)
  return m ? m[1] : null
}

/** A US place from Oracle's "City, ST, United States". */
export function isUsOracleLocation(loc: string | null | undefined): boolean {
  return !!loc && /,\s*United States$/i.test(loc.trim())
}

export function oracleBoardsForRun<T>(boards: readonly T[], now: Date): T[] {
  const slot = now.getUTCHours() % ORACLE_GROUPS
  return boards.filter((_, i) => i % ORACLE_GROUPS === slot)
}
