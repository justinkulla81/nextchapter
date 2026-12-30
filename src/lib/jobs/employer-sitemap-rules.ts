// The employer sitemap feed's pure rules (no database, no network). The job is src/lib/jobs/employer-sitemap-feed.ts.
import { regionPlace } from '@/lib/jobs/regional-employer-boards'

/** Boards are split into this many groups; a run (every 2 hours) reads one, so each board is read once a day (2026-12-20: ~420 boards). */
export const SITEMAP_GROUPS = 12
export const SITEMAP_MAX_FILES = 60
export const SITEMAP_MAX_NEW_PER_BOARD = 40
/** Avature search pages read per board per run (6-12 jobs a page). */
export const AVATURE_MAX_PAGES = 120
export const SITEMAP_BUDGET_MS = 250_000
/** A sitemap with fewer job links than this, or under half the jobs we hold from it, is a broken read: nothing is archived. */
export const SITEMAP_MIN_JOBS = 5
export const SKIP_RETRY_DAYS = 30

/** A sitemap's <loc> links. A space inside a link (UofL Health's "...-ref-JR 2026-115924") is kept, written as %20. */
export function locsOf(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)]
    .map((m) => m[1].replace(/&amp;/g, '&').replace(/\s+/g, '%20'))
    .filter(Boolean)
}

export function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex[\s>]/i.test(xml.slice(0, 2000))
}

/** "Sitemap:" lines of a robots.txt. */
export function robotsSitemaps(robots: string): string[] {
  return robots.split(/\r?\n/).flatMap((l) => {
    const m = l.match(/^\s*sitemap:\s*(\S+)/i)
    return m ? [m[1]] : []
  })
}

const LOCALE = /^\/([a-z]{2}(?:-[a-z]{2})?)\//i

/** The job's id in its link: the last path segment that holds a digit, else the whole path. */
export function jobIdOf(url: string): string {
  try {
    const u = new URL(url)
    // Taleo and similar put the id in the query (jobdetail.ftl?job=184935&lang=en).
    const q = u.searchParams.get('job') ?? u.searchParams.get('jobId') ?? u.searchParams.get('rid')
    if (q) return q.toLowerCase()
    const segs = u.pathname.split('/').filter(Boolean)
    for (let i = segs.length - 1; i >= 0; i--) if (/\d/.test(segs[i])) return segs[i].toLowerCase()
    return segs.join('/').toLowerCase()
  } catch {
    return url
  }
}

/** Job links of a board: on the board's host, under its job path, one link per job (the English or locale-free copy of a translated job). */
export function jobLinks(urls: string[], host: string, match: string): string[] {
  const byId = new Map<string, string>()
  const rank = (path: string) => {
    const m = path.match(LOCALE)
    if (!m) return 0
    return /^en(-us)?$/i.test(m[1]) ? 1 : 2
  }
  for (const u of urls) {
    let parsed: URL
    try { parsed = new URL(u) } catch { continue }
    if (parsed.hostname.toLowerCase() !== host) continue
    const path = parsed.pathname
    const withoutLocale = path.replace(LOCALE, '/')
    const at = path.includes(match) ? path.indexOf(match) + match.length : withoutLocale.includes(match.replace(LOCALE, '/')) ? withoutLocale.indexOf(match.replace(LOCALE, '/')) + match.replace(LOCALE, '/').length + (path.length - withoutLocale.length) : -1
    // A job link, not the search page the job path itself serves ("/job/", "/en/jobs/").
    if (at < 0 || path.slice(at).replace(/\//g, '') === '') continue
    const id = jobIdOf(u)
    const prev = byId.get(id)
    if (!prev || rank(path) < rank(new URL(prev).pathname)) byId.set(id, u)
  }
  return [...byId.values()]
}

export const normTitle = (t: string) => t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

export function boardsForSitemapRun<B>(boards: readonly B[], now: Date): B[] {
  const g = Math.floor(now.getTime() / 7_200_000) % SITEMAP_GROUPS
  return boards.filter((_, i) => i % SITEMAP_GROUPS === g)
}

/** True when a job link's path names a Louisville-region town ("/job/louisville/...", "...-us-ky-louisville-2002-papa-johns-blvd/"). */
export function linkInRegion(url: string): boolean {
  try {
    return regionPlace(decodeURIComponent(new URL(url).pathname).replace(/[-_/+]+/g, ' ')) !== null
  } catch {
    return false
  }
}

/** The new links a run fetches: the region's first (or only), then the rest, up to the board's cap. */
export function sitemapCandidates(fresh: string[], opts: { region?: 'first' | 'only'; max: number }): string[] {
  if (!opts.region) return fresh.slice(0, opts.max)
  const near = fresh.filter(linkInRegion)
  return (opts.region === 'only' ? near : [...near, ...fresh.filter((u) => !linkInRegion(u))]).slice(0, opts.max)
}

/** A town and state as a match key: "Bradenton, FL", "Bradenton, FL, United States" and "bradenton, fl, US" alike; '' when the place
 * is not a town and state (a state alone, none). */
const placeKey = (location: string | null | undefined) => {
  const parts = (location ?? '').toLowerCase().replace(/[^a-z,]/g, '').split(',').filter(Boolean)
  return parts.length >= 2 ? parts.slice(0, 2).join(',') : ''
}

/** The jobs a board already holds, to skip a second copy of the same job (the crawler's, under another link): the same title at
 * the same place. A multi-site employer posts one title in many towns (Sound Physicians' "Chief Anesthesiologist" in five), and
 * those are different jobs. When either side has no place, the title alone decides, as before (2026-12-30). */
export function heldJobs(rows: readonly { title: string; location?: string | null }[]) {
  const keys = new Set<string>()
  const titles = new Set<string>()
  const placeless = new Set<string>()
  const add = (title: string, location?: string | null) => {
    const t = normTitle(title)
    const p = placeKey(location)
    titles.add(t)
    if (p) keys.add(`${t}|${p}`)
    else placeless.add(t)
  }
  for (const r of rows) add(r.title, r.location)
  return {
    has: (title: string, location?: string | null) => {
      const t = normTitle(title)
      const p = placeKey(location)
      return placeless.has(t) || (p ? keys.has(`${t}|${p}`) : titles.has(t))
    },
    add,
  }
}
