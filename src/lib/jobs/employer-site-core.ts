// Pure readers for two kinds of employer job sites, used by the competitor-board employer feed (competitor-board-employer-feed.ts):
//  - iCIMS career portals (careers-<company>.icims.com): the search list pages, which carry each job's title and locations.
//  - An employer's own career site (Phenom, Jibe, Radancy and the like): its robots.txt and sitemap, which list the job pages.
//    Each job page carries schema.org JobPosting data, read with parseJobPostingLd (gov-feed-core.ts).
// No network or database here, so the rules are tested on saved pages.
import { decodeEntities } from '@/lib/jobs/gov-feed-core'

export interface IcimsListing { id: string; title: string; url: string; locations: string[] }

const clean = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

/**
 * The jobs on one iCIMS search page (/jobs/search?pr=N&in_iframe=1). Card layouts give the title and locations ("US-CO-Denver",
 * plus "Additional Locations" split by " | "); older table layouts give only the link and title, and an empty location list.
 */
export function parseIcimsList(html: string, host: string): IcimsListing[] {
  const out = new Map<string, IcimsListing>()
  const hostRe = host.replace(/\./g, '\\.')
  const link = new RegExp(`href="https://${hostRe}/jobs/(\\d+)/(?:[^"/]+/)?job(?:\\?[^"]*)?"[^>]*>([\\s\\S]*?)</a>`, 'g')
  const cards = html.split(/<li class="iCIMS_JobCardItem"/)
  const blocks = cards.length > 1 ? cards.slice(1) : [html]
  for (const block of blocks) {
    let m: RegExpExecArray | null
    link.lastIndex = 0
    while ((m = link.exec(block))) {
      const id = m[1]
      if (out.has(id)) continue
      const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/.exec(m[2])
      const title = clean(h3 ? h3[1] : m[2]).replace(/^Title\s*/i, '')
      const locations: string[] = []
      if (cards.length > 1) {
        const re = /field-label">(?:Location : Location|Additional Locations|Location)<\/span>\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g
        let l: RegExpExecArray | null
        while ((l = re.exec(block))) locations.push(...clean(l[1]).split('|').map((x) => x.trim()).filter(Boolean))
      }
      if (title) out.set(id, { id, title, url: `https://${host}/jobs/${id}/job`, locations })
    }
  }
  return [...out.values()]
}

/** How many search pages the iCIMS list has ("Page 1 of 5"), 1 when it does not say. */
export function icimsPageCount(html: string): number {
  const m = /Page\s+\d+\s+of\s+(\d+)/i.exec(html)
  return m ? Math.max(1, Number(m[1])) : 1
}

/** An iCIMS location ("US-CO-Denver") as "Denver, CO", which statesFromLocation reads; anything else unchanged. */
export function icimsPlace(loc: string): string {
  const m = /^US-([A-Z]{2})-(.+)$/.exec(loc.trim())
  return m ? `${m[2].trim()}, ${m[1]}` : loc
}

export interface RobotsRules { disallowAll: boolean; crawlDelaySec: number | null; sitemaps: string[]; disallow: string[] }

/** The rules for every user agent ("*") in a robots.txt, and its sitemaps. */
export function parseRobots(txt: string): RobotsRules {
  const rules: RobotsRules = { disallowAll: false, crawlDelaySec: null, sitemaps: [], disallow: [] }
  let forAll = false
  let lastWasAgent = false
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const value = m[2].trim()
    if (key === 'sitemap') { if (value) rules.sitemaps.push(value); continue }
    if (key === 'user-agent') {
      forAll = lastWasAgent ? forAll || value === '*' : value === '*'
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!forAll) continue
    if (key === 'disallow' && value) {
      if (value === '/') rules.disallowAll = true
      else rules.disallow.push(value)
    }
    if (key === 'crawl-delay' && /^\d+(\.\d+)?$/.test(value)) rules.crawlDelaySec = Number(value)
  }
  return rules
}

/** Whether robots rules allow a path (prefix rules, with * as a wildcard and $ as the end). */
export function robotsAllows(rules: RobotsRules, path: string): boolean {
  if (rules.disallowAll) return false
  return !rules.disallow.some((d) => {
    const re = new RegExp('^' + d.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    return re.test(path)
  })
}

/**
 * The job pages a career site's sitemap lists, on its own host: paths with a /job/ or /jobs/ segment followed by an id or a
 * slug (Phenom /us/en/job/R-36671, Jibe /jobs/99492), never the search, category or blog pages.
 */
export function careerSiteJobUrls(xml: string, host: string): string[] {
  const out = new Set<string>()
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    let u: URL
    try { u = new URL(m[1].replace(/&amp;/g, '&')) } catch { continue }
    if (u.hostname.toLowerCase() !== host) continue
    if (!/\/jobs?\/[^/]*\d[^/]*(\/[^/]*)?\/?$/i.test(u.pathname)) continue
    if (/\/(search|category|categories|location|locations|blog|c)\//i.test(u.pathname)) continue
    out.add(`${u.origin}${u.pathname}${u.search}`)
  }
  return [...out]
}

/** Child sitemaps of a sitemap index (all of them; the caller caps how many it reads). */
export function sitemapChildren(xml: string): string[] {
  if (!/<sitemapindex/i.test(xml)) return []
  const out: string[] = []
  const re = /<sitemap>[\s\S]*?<loc>\s*([^<\s]+)\s*<\/loc>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) out.push(m[1].replace(/&amp;/g, '&'))
  return out
}

// ---------------------------------------------------------------------------------------------------------------------
// Paylocity (recruiting.paylocity.com). Each employer has one list page, /Recruiting/Jobs/All/<company guid>, whose
// window.pageData carries every open job with its city and state. Each job page, /Recruiting/Jobs/Details/<id>, carries the
// text (description, requirements, pay) and links back to the employer's list page. The host serves no robots.txt (2026-12-18).

export const PAYLOCITY_HOST = 'recruiting.paylocity.com'
export const paylocityJobUrl = (id: string | number) => `https://${PAYLOCITY_HOST}/Recruiting/Jobs/Details/${id}`
export const paylocityListUrl = (guid: string) => `https://${PAYLOCITY_HOST}/Recruiting/Jobs/All/${guid}`

export interface PaylocityListing { id: string; title: string; location: string; postedAt: string | null; remote: boolean }

type PaylocityJob = {
  JobId?: number; JobTitle?: string; PublishedDate?: string; IsInternal?: boolean; IsRemote?: boolean
  JobLocation?: { City?: string | null; State?: string | null; Country?: string | null } | null
}

/** The open public jobs on an employer's list page; null when the page carries no job data (a changed layout or an error page). */
export function parsePaylocityList(html: string): PaylocityListing[] | null {
  const start = html.indexOf('window.pageData = ')
  if (start < 0) return null
  const end = html.indexOf('</script>', start)
  const raw = html.slice(start + 'window.pageData = '.length, end < 0 ? undefined : end).trim().replace(/;\s*$/, '')
  let data: { Jobs?: PaylocityJob[] }
  try { data = JSON.parse(raw) } catch { return null }
  if (!Array.isArray(data.Jobs)) return null
  return data.Jobs
    .filter((j) => j.JobId && j.JobTitle && !j.IsInternal)
    .map((j) => ({
      id: String(j.JobId),
      title: decodeEntities(j.JobTitle!).trim(),
      location: [j.JobLocation?.City, j.JobLocation?.State].filter(Boolean).join(', ') || (j.IsRemote ? 'Remote, United States' : ''),
      postedAt: j.PublishedDate ?? null,
      remote: !!j.IsRemote,
    }))
}

/** The employer's company guid, from a job page's link to its list page. */
export function paylocityGuidFromPage(html: string): string | null {
  return /\/Recruiting\/Jobs\/All\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(html)?.[1].toLowerCase() ?? null
}

/** A job page's text (job type, description, requirements, pay) as HTML, and its job type; null when the page has no job body. */
export function paylocityJobBody(html: string): { html: string; jobType: string | null } | null {
  const start = html.indexOf('class="job-preview-details"')
  if (start < 0) return null
  const marker = html.indexOf('class="preview-bottom-apply-btn"', start)
  const endAt = marker > start ? html.lastIndexOf('<', marker) : -1
  const body = html.slice(start, endAt > start ? endAt : start + 60_000).replace(/<div class="mobile-apply-btn">[\s\S]*?<\/div>/, '')
  const jobType = /Job Type<\/div>\s*<div>([^<]+)<\/div>/.exec(body)?.[1].trim() ?? null
  const text = clean(body)
  return text.length > 40 ? { html: body.slice(body.indexOf('>') + 1), jobType } : null
}
