// Oracle gives a career site a second address, /sites/CX/, that lists exactly the same jobs. Read as two sites, every job was on the
// board twice (714 pairs at these six employers). Checked 2026-12-31: the two lists held the same job numbers at each. The address kept is
// the site's own number; oracle-national-boards.ts lists only that one, and the crawler's jobs are moved to it on import.
const KEPT_SITE: Record<string, string> = {
  'egug.fa.us2.oraclecloud.com': 'cx_1',
  'ertd.fa.us2.oraclecloud.com': 'CX_1001',
  'eswt.fa.us6.oraclecloud.com': 'CX_1001',
  'fa-evly-saasfaprod1.fa.ocs.oraclecloud.com': 'CX_1',
  'hcps.fa.us2.oraclecloud.com': 'CX_1',
  'ibmwjb.fa.ocs.oraclecloud.com': 'CX_1',
}

export const ONE_ADDRESS_HOSTS: readonly string[] = Object.keys(KEPT_SITE)

/** The one address we keep for a job; any other link comes back unchanged. */
export function oneAddress(url: string): string {
  const m = /^(https:\/\/([^/]+)\/hcmUI\/CandidateExperience\/[^/]+\/sites\/)CX(\/job\/.*)$/.exec(url)
  const site = m && KEPT_SITE[m[2]]
  return m && site ? `${m[1]}${site}${m[3]}` : url
}

/** The import's jobs, each at its one address, and once: the crawler sends both copies. The first copy is kept. */
export function atOneAddress<T extends { url: string; duplicateOf?: string | null }>(jobs: T[]): T[] {
  const moved = new Set<string>()
  const own = new Set(jobs.map((j) => j?.url))
  return jobs.flatMap((j) => {
    if (typeof j?.url !== 'string') return [j]
    const url = oneAddress(j.url)
    const duplicateOf = typeof j.duplicateOf === 'string' ? oneAddress(j.duplicateOf.trim()) : j.duplicateOf
    if (url === j.url) return duplicateOf === j.duplicateOf ? [j] : [{ ...j, duplicateOf }]
    if (own.has(url) || moved.has(url)) return []
    moved.add(url)
    return [{ ...j, url, duplicateOf }]
  })
}
