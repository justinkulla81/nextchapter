import { isRelevantTitle } from '@/lib/jobs/gov-titles'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { normalizeOrgName } from '@/lib/text/org-name-match'
// Pure parts of the competitor job board reader (competitor-boards.ts): reading a board's public sitemap and pages, and telling
// which job system an employer's job really comes from. No database or network here, so the rules are tested on saved pages.
//
// The boards are Findem's regional boards (built on Getro), Cavuno's and JBoard's. Each board copies its employers' jobs from
// their own career sites; we count the board (how big it is, how many employers) and read each employer's jobs from its own
// system, never from the competitor's copy (employer discovery rule, CLAUDE.md).

export type BoardPlatform = 'GETRO' | 'CAVUNO' | 'JBOARD'
export const BOARD_PLATFORMS: BoardPlatform[] = ['GETRO', 'CAVUNO', 'JBOARD']
export const PLATFORM_LABEL: Record<BoardPlatform, string> = { GETRO: 'Getro (Findem)', CAVUNO: 'Cavuno', JBOARD: 'JBoard' }

export interface BoardEmployerListing { slug: string; name: string | null; jobUrls: string[] }

/** A board's root (https://host, no path), or null when the text is not a web address. */
export function boardRoot(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    if (!u.hostname.includes('.')) return null
    return `https://${u.hostname.toLowerCase()}`
  } catch {
    return null
  }
}

/** Every <loc> in a sitemap or sitemap index. */
export function sitemapLocs(xml: string): string[] {
  const out: string[] = []
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) out.push(m[1].replace(/&amp;/g, '&'))
  return out
}

/** The JSON a Next.js page embeds in its __NEXT_DATA__ script, or null. */
export function nextData(html: string): Record<string, unknown> | null {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)
  if (!m) return null
  try {
    return JSON.parse(m[1]) as Record<string, unknown>
  } catch {
    return null
  }
}

type GetroState = {
  jobs?: { total?: number; found?: unknown[]; currentJob?: GetroJob | null }
  companies?: { total?: number }
}
type GetroJob = { url?: string; title?: string; organization?: { name?: string; domain?: string; slug?: string } }

function getroState(html: string): GetroState | null {
  const d = nextData(html) as { props?: { pageProps?: { initialState?: GetroState } } } | null
  return d?.props?.pageProps?.initialState ?? null
}

/** Getro: the number of open jobs the board's /jobs page reports. */
export function getroJobTotal(html: string): number | null {
  const t = getroState(html)?.jobs?.total
  return typeof t === 'number' ? t : null
}

/**
 * Getro and Cavuno: the employers and their job pages, from the board's (job) sitemap. Employer pages are /companies/<slug>, job pages
 * /companies/<slug>/jobs/<id-title>. Names are not in the sitemap; they come from a job page (getroJobPage).
 */
export function getroSitemapEmployers(xml: string, root: string): BoardEmployerListing[] {
  const bySlug = new Map<string, BoardEmployerListing>()
  for (const loc of sitemapLocs(xml)) {
    if (!loc.toLowerCase().startsWith(root)) continue
    const m = /^\/companies\/([^/?#]+)(?:\/jobs\/([^/?#]+))?\/?$/.exec(loc.slice(root.length))
    if (!m) continue
    const slug = decodeURIComponent(m[1])
    const e = bySlug.get(slug) ?? { slug, name: null, jobUrls: [] }
    if (m[2]) e.jobUrls.push(loc)
    bySlug.set(slug, e)
  }
  return [...bySlug.values()]
}

/** Getro: the original link of a job (the employer's own posting) and the employer's name, from the board's job page. */
export function getroJobPage(html: string): { applyUrl: string | null; employer: string | null; domain: string | null } | null {
  const job = getroState(html)?.jobs?.currentJob
  if (!job) return null
  return { applyUrl: job.url ?? null, employer: job.organization?.name ?? null, domain: job.organization?.domain ?? null }
}

/** Sitemap indexes (Cavuno, JBoard, large Getro boards): the child sitemaps that list job (and Getro company) pages. */
export function jobSitemapsFromIndex(platform: BoardPlatform, xml: string): string[] {
  const locs = sitemapLocs(xml)
  if (platform === 'CAVUNO') return locs.filter((l) => /\/sitemap\/jobs-details\.xml$/.test(l))
  if (platform === 'JBOARD') return locs.filter((l) => /\/sitemap-jobs-\d+\.xml$/.test(l))
  // Large Getro boards split the sitemap: sitemap_main, sitemap_companies, sitemap_jobs1..N.
  if (platform === 'GETRO') return locs.filter((l) => /\/sitemap_(companies|jobs\d*)\.xml$/.test(l))
  return []
}

/** JBoard: the job pages (/jobs/<id-title>) a job sitemap lists. */
export function jboardJobUrls(xml: string, root: string): string[] {
  return sitemapLocs(xml).filter((l) => l.toLowerCase().startsWith(root) && /^\/jobs\/\d+[^/]*\/?$/.test(l.slice(root.length)))
}

/** The hiring organization's name from a page's JSON-LD JobPosting, or null. */
export function jsonLdEmployer(html: string): string | null {
  const re = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    try {
      const d = JSON.parse(m[1]) as unknown
      for (const item of Array.isArray(d) ? d : [d]) {
        const o = item as { '@type'?: string; hiringOrganization?: { name?: string } }
        if (o?.['@type'] === 'JobPosting' && o.hiringOrganization?.name) return o.hiringOrganization.name.trim()
      }
    } catch { /* not JSON */ }
  }
  return null
}

const unescapeJson = (s: string) => { try { return JSON.parse(`"${s}"`) as string } catch { return s } }

/** Cavuno: the job's Apply link (the employer's own posting) and the employer, from the board's job page. */
export function cavunoJobPage(html: string): { applyUrl: string | null; employer: string | null; domain: string | null } | null {
  const apply = /applicationUrl:"((?:[^"\\]|\\.)*)"/.exec(html)?.[1]
  const employer = jsonLdEmployer(html)
  if (!apply && !employer) return null
  return { applyUrl: apply ? unescapeJson(apply) : null, employer, domain: null }
}

/** JBoard: the job's apply_to link (in window.job, before related jobs' links) and the employer, from the board's job page. */
export function jboardJobPage(html: string): { applyUrl: string | null; employer: string | null; domain: string | null } | null {
  const at = html.indexOf('window.job')
  const apply = at >= 0 ? /"apply_to":"((?:[^"\\]|\\.)*)"/.exec(html.slice(at))?.[1] : undefined
  const employer = jsonLdEmployer(html)
  if (!apply && !employer) return null
  return { applyUrl: apply ? unescapeJson(apply) : null, employer, domain: null }
}

/** A slug for an employer known only by name (JBoard). */
export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unknown'
}

/** A readable name from a board slug ("health-alliance-plan-2" → "Health Alliance Plan"), until a job page gives the real one. */
export function nameFromSlug(slug: string): string {
  return slug.replace(/-\d+$/, '').split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
}

export type JobSystem =
  | 'workday' | 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'ukg' | 'oracle' | 'icims' | 'csod' | 'bamboohr' | 'adp'
  | 'peopleadmin' | 'paylocity' | 'careersite' | 'neogov' | 'other'

/** Systems the competitor-board employer feed can read (competitor-board-employer-feed.ts). */
export const READABLE_SYSTEMS: JobSystem[] = [
  'workday', 'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'ukg', 'oracle', 'icims', 'csod', 'bamboohr', 'adp', 'paylocity', 'careersite',
]
/** Systems we identify but do not read: PeopleAdmin's robots.txt disallows every crawler but a few named ones (checked 2026-12-17). */
export const BARRED_SYSTEMS: JobSystem[] = ['peopleadmin']
/** Systems another feed already reads in full: NEOGOV (governmentjobs.com) through the national NEOGOV sitemap feed (neogov-national-relay.ts, on the GitHub relay). */
export const READ_ELSEWHERE_SYSTEMS: JobSystem[] = ['neogov']

/**
 * Hosts that are not an employer's own career site: aggregators, social sites and the competitor platforms themselves. A job
 * linking there is 'other' (not read), never 'careersite'.
 */
const NOT_A_CAREER_SITE = /(^|\.)(linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|monster\.com|careerbuilder\.com|simplyhired\.com|getro\.com|cavuno\.(com|app)|jboard\.io|google\.com|facebook\.com|hireology\.com|jobs\.net|usajobs\.gov|talent\.com|snagajob\.com|adzuna\.com)$/

/**
 * Which job system a job link is on, and the key of the employer's board there:
 *   workday          '<tenant>.<wdN>|<site>'        greenhouse/lever/ashby  '<token>'
 *   smartrecruiters  '<CompanyIdentifier>'          ukg                     '<host>|<TENANT>|<guid>'
 *   oracle           '<host>|<siteNumber>'          csod                    '<host>|<corp>|<siteId>'
 *   icims / careersite / other   '<host>'
 * careersite: any other host that could be the employer's own career site (read through its sitemap and the schema.org
 * JobPosting data on each job page). `boardHosts` are the competitor boards' own hosts, never a career site.
 * Null for something that is not a web address.
 */
/** A link to an aggregator, a form or the competitor board itself: it says nothing about the employer's own job system. */
export function isAggregatorLink(link: string | null | undefined, boardHosts: string[] = []): boolean {
  if (!link) return true
  try {
    const host = new URL(link.trim()).hostname.toLowerCase()
    return NOT_A_CAREER_SITE.test(host) || boardHosts.some((b) => host === b || host.endsWith(`.${b}`))
  } catch {
    return true
  }
}

/**
 * The employer's own job system, from the page its career address lands on (careers.<domain>, jobs.<domain> or <domain>/careers):
 * the address itself when it is a known job system, else the first link on the page to a readable job system (the "Search jobs"
 * button to Workday and the like), else the page's host when it is a careers or jobs host of the employer's own domain (read as a
 * career site). Null when the page shows none of these (a corporate page, never read for jobs).
 */
export function careerSystemFromPage(finalUrl: string, html: string, domain: string): { system: JobSystem; key: string } | null {
  const own = identifyJobSystem(finalUrl)
  if (own && own.system !== 'careersite' && own.system !== 'other') return own
  for (const m of html.matchAll(/href\s*=\s*["'](https?:\/\/[^"'#\s]+)["']/gi)) {
    const sys = identifyJobSystem(m[1].replace(/&amp;/g, '&'))
    if (sys && sys.system !== 'careersite' && sys.system !== 'other') return sys
  }
  let host: string
  try { host = new URL(finalUrl).hostname.toLowerCase() } catch { return null }
  const d = domain.toLowerCase().replace(/^www\./, '')
  return own?.system === 'careersite' && /^(careers?|jobs)\./.test(host) && (host.endsWith(`.${d}`)) ? own : null
}

export function identifyJobSystem(link: string | null | undefined, boardHosts: string[] = []): { system: JobSystem; key: string } | null {
  if (!link) return null
  let u: URL
  try {
    u = new URL(link.trim())
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  const parts = u.pathname.split('/').filter(Boolean)
  let m: RegExpExecArray | null
  if ((m = /^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/.exec(host))) {
    // /<locale>/<site>/job/... or /<site>/job/...
    const site = /^[a-z]{2}-[A-Z]{2}$/.test(parts[0] ?? '') ? parts[1] : parts[0]
    return site ? { system: 'workday', key: `${m[1]}.${m[2]}|${site}` } : { system: 'other', key: host }
  }
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    const forParam = u.searchParams.get('for')
    const token = forParam ?? (parts[0] === 'embed' ? null : parts[0])
    return token ? { system: 'greenhouse', key: token.toLowerCase() } : { system: 'other', key: host }
  }
  if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') return parts[0] ? { system: 'lever', key: parts[0].toLowerCase() } : { system: 'other', key: host }
  if (host === 'jobs.ashbyhq.com') return parts[0] ? { system: 'ashby', key: decodeURIComponent(parts[0]) } : { system: 'other', key: host }
  if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') {
    const id = parts[0] === 'oneclick-ui' ? null : parts[0]
    return id ? { system: 'smartrecruiters', key: id } : { system: 'other', key: host }
  }
  // UKG Pro Recruiting, on its old host (recruiting.ultipro.com) or its new one (<company>.rec.pro.ukg.net): the same API on both.
  if (/^recruiting\d*\.ultipro\.com$/.test(host) || /^[a-z0-9-]+\.rec\.pro\.ukg\.net$/.test(host)) {
    const jb = parts.findIndex((p) => p.toLowerCase() === 'jobboard')
    return jb === 1 && parts[2] ? { system: 'ukg', key: `${host}|${parts[0]}|${parts[2]}` } : { system: 'other', key: host }
  }
  if (host.endsWith('.oraclecloud.com')) {
    const i = parts.indexOf('sites')
    return i >= 0 && parts[i + 1] ? { system: 'oracle', key: `${host}|${parts[i + 1]}` } : { system: 'other', key: host }
  }
  // Workday's other career-site address: https://wd5.myworkdaysite.com/[<locale>/]recruiting/<tenant>/<site>/job/...
  if ((m = /^(wd\d+)\.myworkdaysite\.com$/.exec(host))) {
    const i = parts.indexOf('recruiting')
    return i >= 0 && parts[i + 1] && parts[i + 2] ? { system: 'workday', key: `${parts[i + 1]}.${m[1]}|${parts[i + 2]}` } : { system: 'other', key: host }
  }
  if (host.endsWith('.icims.com')) return { system: 'icims', key: host }
  if (host.endsWith('.csod.com')) {
    const i = parts.indexOf('careersite')
    const corp = u.searchParams.get('c') ?? host.split('.')[0]
    return i >= 0 && /^\d+$/.test(parts[i + 1] ?? '') ? { system: 'csod', key: `${host}|${corp}|${parts[i + 1]}` } : { system: 'other', key: host }
  }
  if ((m = /^([a-z0-9-]+)\.bamboohr\.com$/.exec(host)) && m[1] !== 'www' && m[1] !== 'app') return { system: 'bamboohr', key: m[1] }
  // ADP Workforce Now: the company's public career center, keyed by its cid (and ccId) in the job link.
  if (host === 'workforcenow.adp.com') {
    const cid = u.searchParams.get('cid')
    return cid && /^[0-9a-f-]{36}$/i.test(cid) ? { system: 'adp', key: `${cid}|${u.searchParams.get('ccId') ?? ''}` } : { system: 'other', key: host }
  }
  // Paylocity: keyed by the employer's company guid (its list page, /Recruiting/Jobs/All/<guid>). A link to one job
  // (/Recruiting/Jobs/Details/<id> or /Apply/<id>) is keyed 'job:<id>' until the tracer reads that page for the guid.
  if (host === 'recruiting.paylocity.com') {
    const all = /\/jobs\/all\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(u.pathname)
    if (all) return { system: 'paylocity', key: all[1].toLowerCase() }
    const job = /\/jobs\/(?:details|apply)\/(\d+)/i.exec(u.pathname)
    return job ? { system: 'paylocity', key: `job:${job[1]}` } : { system: 'other', key: host }
  }
  if (/^[a-z0-9-]+\.peopleadmin\.com$/.test(host) && !/^(www|app|info)\./.test(host)) return { system: 'peopleadmin', key: host }
  if (/(^|\.)governmentjobs\.com$/.test(host)) return { system: 'neogov', key: parts[0] === 'careers' && parts[1] ? parts[1].toLowerCase() : host }
  if (NOT_A_CAREER_SITE.test(host) || boardHosts.some((b) => host === b || host.endsWith(`.${b}`))) return { system: 'other', key: host }
  // Other job systems with no reader yet (Taleo, Paycom, Dayforce (its job API refuses non-browser clients), Paycor ...) stay 'other' with their host.
  if (/(^|\.)(taleo\.net|adp\.com|paycomonline\.net|paycomonline\.com|dayforcehcm\.com|paycor\.com|paylocity\.com|applicantpro\.com|jobvite\.com|applytojob\.com|workable\.com|successfactors\.(com|eu)|isolvedhire\.com|schoolspring\.com|redroverk12\.com|frontlineeducation\.com|applitrack\.com|peopleadmin\.com|ultipro\.com|ukg\.net)$/.test(host)) return { system: 'other', key: host }
  return { system: 'careersite', key: host }
}

/** US states the board covers, from two-letter codes in free text ("MI, OH"). Anything else is dropped. */
export function parseStates(text: string): string[] {
  const out = new Set<string>()
  for (const raw of text.split(/[,;/\s]+/)) {
    const t = raw.trim().toUpperCase()
    if (US_STATES.has(t)) out.add(t)
  }
  return [...out].sort()
}

const US_STATES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA',
  'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX',
  'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
])

/**
 * A board's comparison with our jobs: the live jobs we carry in its states (every state for a national board, one with no
 * states), and those from the employers listed on it. Pure; the counts come from two grouped queries (compareBoardsWithOurJobs).
 */
export function boardComparison(
  states: string[],
  jobsByState: Map<string, number>,
  boardCompanyIds: Set<string>,
  jobsByCompanyState: { companyId: string; state: string; count: number }[],
): { ourJobCount: number; ourEmployerJobCount: number } {
  const inBoard = (st: string) => states.length === 0 || states.includes(st)
  let ourJobCount = 0
  for (const [st, c] of jobsByState) if (inBoard(st)) ourJobCount += c
  let ourEmployerJobCount = 0
  for (const r of jobsByCompanyState) if (boardCompanyIds.has(r.companyId) && inBoard(r.state)) ourEmployerJobCount += r.count
  return { ourJobCount, ourEmployerJobCount }
}

/**
 * Where a board out-lists us: each listed employer's live jobs with us in the board's states (null when the employer is not
 * matched to a company, so none of our jobs can be counted as its), and the board's gap: the jobs on their board at employers
 * we carry none of there, and how many such employers. Pure, so the rule is tested without a database.
 */
export function boardGap(
  states: string[],
  employers: { id: string; companyId: string | null; jobCount: number; inScopeJobCount?: number | null }[],
  jobsByCompanyState: { companyId: string; state: string; count: number }[],
): { perEmployer: Map<string, number | null>; gapJobCount: number; gapEmployerCount: number; gapInScopeJobCount: number | null } {
  const inBoard = (st: string) => states.length === 0 || states.includes(st)
  const ours = new Map<string, number>()
  for (const r of jobsByCompanyState) if (inBoard(r.state)) ours.set(r.companyId, (ours.get(r.companyId) ?? 0) + r.count)
  const perEmployer = new Map<string, number | null>()
  let gapJobCount = 0
  let gapEmployerCount = 0
  let gapInScopeJobCount: number | null = null
  for (const e of employers) {
    const n = e.companyId ? ours.get(e.companyId) ?? 0 : null
    perEmployer.set(e.id, n)
    if (e.jobCount > 0 && !n) {
      gapJobCount += e.jobCount
      gapEmployerCount++
      if (e.inScopeJobCount != null) gapInScopeJobCount = (gapInScopeJobCount ?? 0) + e.inScopeJobCount
    }
  }
  return { perEmployer, gapJobCount, gapEmployerCount, gapInScopeJobCount }
}

/** What stands between us and an employer's jobs on a board we out-list, for the boards page. */
export function gapReason(system: string | null, matched: boolean): string {
  if (!system) return 'Not traced yet; the daily trace reaches it'
  if (system === 'none') return 'The board gives no link to its jobs'
  if ((BARRED_SYSTEMS as string[]).includes(system)) return 'Its job system bars crawlers'
  if ((READ_ELSEWHERE_SYSTEMS as string[]).includes(system)) return 'Read by our NEOGOV feed; not matched to its jobs yet'
  if ((READABLE_SYSTEMS as string[]).includes(system)) return matched ? 'We read its system; no jobs in these states yet' : 'We read its system; its jobs arrive with the next read'
  return 'Its job system has no reader yet'
}


// ---------------------------------------------------------------------------------------------------------------------
// Like with like: their boards count every job; we carry professional and management roles. A job's title is in its address on
// all three platforms (/companies/<employer>/jobs/<id>-<title>, /jobs/<id>-<title>), so each board's jobs are sorted by our own
// screen (the one the employer feed uses: isRelevantTitle and screenImportedJob) without reading their listings.

/** The job title in a board job address ("73820512-sub-bus-driver-hourly" -> "sub bus driver hourly"); '' when it carries none. */
export function titleFromJobUrl(url: string): string {
  let last: string
  try { last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '') } catch { return '' }
  const t = last.replace(/^\d+[-_]?/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return /[a-z]{3,}/i.test(t) ? t : ''
}

/** Whether a title is in our scope: a professional or management role our feeds would import. */
export function inOurScope(title: string): boolean {
  return !!title && isRelevantTitle(title) && screenImportedJob(title, 'United States').keep
}

/** How many of these board job addresses are in our scope. */
export function inScopeCount(jobUrls: string[]): number {
  let n = 0
  for (const u of jobUrls) if (inOurScope(titleFromJobUrl(u))) n++
  return n
}

// ---------------------------------------------------------------------------------------------------------------------
// Matching a board's employer to our company when the exact name differs.

/** The name with spaces removed ("cvs health" and "cvshealth" both -> "cvshealth"), the key of the squashed-name index. */
export const squashedOrgName = (name: string) => normalizeOrgName(name).replace(/\s+/g, '')

/** Words that name a site or a country rather than the organization: a parent name is tried when what is dropped has one. */
const SITE_WORDS = /\b(medical cent(er|re)|hospital|health cent(er|re)|clinic|campus|regional|saint|st|county|us|usa|united states|north america|americas)\b/

/**
 * Other names to try, best first, when the board's name for the employer is not ours: without a place in brackets ("The
 * Metrohealth System (Cleveland, Oh)" -> "metrohealth system"), then shorter names when the board names a site or country of
 * the employer ("OSF HealthCare Saint Anthony Medical Center" -> "osf healthcare"; "Kpmg Us" -> "kpmg"). A shorter name must
 * keep two words, or one of four letters or more, and drop a site or country word, so "Health Alliance Plan" never becomes
 * "health alliance".
 */
export function parentNameCandidates(name: string): string[] {
  const out: string[] = []
  const bare = name.replace(/\([^)]*\)/g, ' ')
  if (bare !== name && normalizeOrgName(bare)) out.push(normalizeOrgName(bare))
  const words = normalizeOrgName(bare).split(' ').filter(Boolean)
  for (let keep = words.length - 1; keep >= 1; keep--) {
    const head = words.slice(0, keep)
    if (head.length === 1 && head[0].length < 4) break
    if (SITE_WORDS.test(words.slice(keep).join(' '))) out.push(head.join(' '))
  }
  return [...new Set(out)]
}
