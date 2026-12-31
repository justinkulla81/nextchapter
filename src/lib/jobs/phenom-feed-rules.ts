// The national Phenom feed's pure rules (no database, no network): which jobs are in the US, how a job is matched to rows we
// already hold (the crawler and older imports wrote Phenom links in other forms), and which boards a run lists. The job is
// src/lib/jobs/phenom-feed.ts.

export interface PhenomListJob {
  jobId?: string
  jobSeqNo?: string
  title?: string
  city?: string
  state?: string
  country?: string
  cityStateCountry?: string
  postedDate?: string
}

/** Boards are split into this many groups; a run lists one group, so each board is listed every PHENOM_GROUPS hours. */
export const PHENOM_GROUPS = 6
/** Phenom's search stops at 10,000 results; a board over this is read state by state. */
export const PHENOM_SPLIT_OVER = 9500
export const PHENOM_PAGE = 50
export const PHENOM_LIST_BUDGET_MS = 140_000
export const PHENOM_TOTAL_BUDGET_MS = 260_000
export const PHENOM_MAX_NEW_PER_RUN = 900

export const US_STATE_NAMES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota',
  'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota',
  'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Puerto Rico', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont',
  'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming',
] as const

const US_COUNTRY = /^(united states( of america)?|usa?|u\.s\.a?\.?)$/i

export function isUsJob(j: PhenomListJob): boolean {
  if (j.country) return US_COUNTRY.test(j.country.trim())
  return /,\s*(united states( of america)?|usa?)\s*$/i.test(j.cityStateCountry ?? '')
}

/** "City, State" for the screen and the row, from the list's own fields. */
export function listLocation(j: PhenomListJob): string {
  const place = [j.city, j.state].filter(Boolean).join(', ')
  return place || (j.cityStateCountry ?? '').replace(/,\s*United States( of America)?\s*$/i, '')
}

/** The ids a stored link carries after /job/ (the crawler used jobId, older imports jobSeqNo), lowercased. */
export function linkToken(url: string): string | null {
  const m = url.match(/\/job\/([^/?#]+)/i)
  return m ? decodeURIComponent(m[1]).toLowerCase() : null
}

/** The tokens a listed job can be stored under. */
export function jobTokens(j: PhenomListJob): string[] {
  return [j.jobId, j.jobSeqNo].filter((x): x is string => !!x).map((x) => x.toLowerCase())
}

/** Our own link for a job: the site's locale path and its job id, the form the site's job pages answer to. */
export function phenomJobUrl(host: string, path: string, jobId: string): string {
  return `https://${host}${path ? `/${path}` : ''}/job/${encodeURIComponent(jobId)}`
}

/** The site's locale path from where its home page redirects ("https://x.com/global/en" -> "global/en"); default "us/en". */
export function localePath(location: string | null): string {
  const m = (location ?? '').match(/^(?:https?:\/\/[^/]+)?\/([a-z]{2,6})\/([a-z]{2})\/?$/i)
  return m ? `${m[1].toLowerCase()}/${m[2].toLowerCase()}` : 'us/en'
}

/** The boards a run at `now` lists. */
export function boardsForRun<B>(boards: readonly B[], now: Date): B[] {
  const g = Math.floor(now.getTime() / 3_600_000) % PHENOM_GROUPS
  return boards.filter((_, i) => i % PHENOM_GROUPS === g)
}

/** Kept jobs no row holds (to create), and those at the address of an archived row (to reopen). A job at an open row's address is neither. */
export function splitByExisting<K extends { url: string }>(
  kept: K[], existing: { id: string; url: string; archivedAt: Date | null }[],
): { fresh: K[]; reopen: { job: K; id: string }[] } {
  const byUrl = new Map(existing.map((r) => [r.url, r]))
  const fresh: K[] = []
  const reopen: { job: K; id: string }[] = []
  for (const k of kept) {
    const r = byUrl.get(k.url)
    if (!r) fresh.push(k)
    else if (r.archivedAt) reopen.push({ job: k, id: r.id })
  }
  return { fresh, reopen }
}

/**
 * Our rows that step aside for another source's open row of the same listed job (2026-12-31: about 2,800 jobs at Phenom sites were
 * open twice, the crawler's row at /job/<jobSeqNo> written after ours at /job/<jobId>). Our row -> the row it duplicates. Rows match a
 * listed job by either of its tokens, so one job's two addresses meet here.
 */
export function heldTwice(
  rows: { id: string; url: string; archivedAt: Date | null; addedBy: string | null }[], listed: PhenomListJob[], ours: string,
): Map<string, string> {
  const jobOf = new Map<string, string>()
  for (const j of listed) for (const t of jobTokens(j)) jobOf.set(t, j.jobId ?? t)
  const job = (url: string) => { const t = linkToken(url); return t ? jobOf.get(t) : undefined }
  const other = new Map<string, string>()
  for (const r of rows) {
    if (r.archivedAt || r.addedBy === ours) continue
    const k = job(r.url)
    if (k && !other.has(k)) other.set(k, r.id)
  }
  const out = new Map<string, string>()
  for (const r of rows) {
    if (r.addedBy !== ours) continue
    const k = job(r.url)
    const o = k ? other.get(k) : undefined
    if (o) out.set(r.id, o)
  }
  return out
}
