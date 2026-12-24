import 'server-only'
import { prisma } from '@/lib/prisma'
import { noteAnswer } from '@/lib/jobs/reader-health-rules'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { decodeEntities, htmlToText, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { boardPrefix, fetchDetail, jobUrl, listBoard, worthFetching, yearlyPayFrom, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import { detailUkg, listUkg, ukgLocation, ukgUrl, type UkgBoard } from '@/lib/jobs/gov-ukg-core'
import { detailOracle, listOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import { csodUrl, detailCsod, listCsod, type CsodBoard } from '@/lib/jobs/gov-csod-core'
import { fetchText, parseJobPostingLd } from '@/lib/jobs/gov-feed-core'
import {
  parsePaylocityList, paylocityJobBody, paylocityJobUrl, paylocityListUrl, type PaylocityListing,
  careerSiteJobUrls, icimsPageCount, icimsPlace, parseIcimsList, parseRobots, robotsAllows, sitemapChildren, type IcimsListing,
} from '@/lib/jobs/employer-site-core'
import { statesFromLocation } from '@/lib/pay/market-pay'
import {
  adpDetail, adpLocations, adpUrl, bambooDetail, bambooLocation, bambooUrl, listAdp, listBamboo, type AdpBoard, type AdpJob, type BambooJob, type SlugBoard,
} from '@/lib/jobs/regional-ats-core'
import { READABLE_SYSTEMS, type JobSystem } from '@/lib/vision/competitor-boards-core'

// Weekly (competitor-boards cron, after the board read). The employers listed on competitors' job boards (Findem/Getro, Cavuno,
// JBoard; competitor-boards.ts), read from each employer's OWN job system, never from the competitor's copy. A job is kept only
// when it is located in a state the competitor board covers, so a national employer on a Michigan chamber board brings its
// Michigan jobs, not all of them. A national board (no states) covers the whole country: its employers' jobs anywhere in the
// US are kept (NATIONAL below), still through the same import screen and title filter as every other feed (runBoardFeed, worthFetching).
//
// Database per run: one read of the identified employers (a few hundred rows, ~200 B each), then per employer board one url-prefix
// range read of our rows (id, url, archivedAt, addedBy, ~150 B a row), and the new rows written.

const ADDED_BY = 'competitor_board_feed'

type Local = { employer: string; place: string; states: string[] }

/** The states value of an employer listed on a national board (one with no states): any US state counts. */
export const NATIONAL = 'US'

export const inStates = (location: string | null | undefined, states: string[]) => {
  const found = statesFromLocation(location).states
  if (!states.includes(NATIONAL)) return found.some((s) => states.includes(s))
  // National: a US state, or the country itself ("Remote - US", "United States").
  return found.length > 0 || /\b(?:US|USA)\b/.test(location ?? '') || /\bunited states\b/i.test(location ?? '')
}

async function getJson(url: string, timeoutMs = 20_000): Promise<unknown | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
    noteAnswer(url, res.status, res.headers.get('cf-mitigated'))
    return res.ok ? await res.json() : null
  } catch {
    noteAnswer(url, 0)
    return null
  }
}

function posting(employer: string, title: string, location: string, text: string, postedAt: string | number | null | undefined, timeType?: string | null): FeedPosting {
  const description = text
  const pay = yearlyPayFrom(description)
  const posted = postedAt != null ? new Date(postedAt) : null
  return {
    title: decodeEntities(title).trim(),
    employer,
    location,
    state: statesFromLocation(location).states[0] ?? null,
    description,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    employmentType: /full/i.test(timeType ?? '') ? 'full_time' : /part/i.test(timeType ?? '') ? 'part_time' : null,
    salaryMin: pay?.min ?? null,
    salaryMax: pay?.max ?? null,
  }
}

const base = { addedBy: ADDED_BY, sourceCategory: 'employer', knownFromAnySource: true, worth: worthFetching }

/** Only jobs whose detail is located in the board's states; the list filter lets through what it cannot judge. */
function localOnly<B extends Local>(a: BoardAdapter<B>): BoardAdapter<B> {
  return { ...a, detail: async (b, p) => { const d = await a.detail(b, p); return d && inStates(d.location, b.states) ? d : null } }
}

const workday = (boards: (WorkdayBoard & Local)[]): BoardAdapter<WorkdayBoard & Local> => localOnly({
  ...base,
  sourceName: 'Workday',
  boards,
  prefix: boardPrefix,
  urlOf: (b, p) => jobUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listBoard(b, deadline)
    const near = posts.filter((p) => inStates(p.locationsText, b.states) || /^\d+ locations$/i.test(p.locationsText ?? ''))
    return { posts: near.map((p) => ({ key: p.externalPath, title: p.title, data: p })), complete }
  },
  detail: async (b, p) => fetchDetail(b, p.data as WorkdayListing),
})

type GhJob = { id: number; title: string; location?: { name?: string }; content?: string; updated_at?: string }
const greenhouse = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Greenhouse',
  boards,
  prefix: (b) => `https://job-boards.greenhouse.io/${b.token}/`,
  urlOf: (b, p) => `https://job-boards.greenhouse.io/${b.token}/jobs/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs?content=true`)) as { jobs?: GhJob[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    return { posts: d.jobs.filter((j) => inStates(j.location?.name, b.states)).map((j) => ({ key: String(j.id), title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as GhJob
    return posting(b.employer, j.title, j.location?.name ?? b.place, htmlToText(decodeEntities(j.content ?? '')), j.updated_at)
  },
})

type AshbyJob = { id: string; title: string; location?: string; descriptionHtml?: string; publishedAt?: string; employmentType?: string }
const ashby = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Ashby',
  boards,
  prefix: (b) => `https://jobs.ashbyhq.com/${b.token}/`,
  urlOf: (b, p) => `https://jobs.ashbyhq.com/${b.token}/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.token)}`)) as { jobs?: AshbyJob[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    return { posts: d.jobs.filter((j) => inStates(j.location, b.states)).map((j) => ({ key: j.id, title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as AshbyJob
    return posting(b.employer, j.title, j.location ?? b.place, htmlToText(j.descriptionHtml ?? ''), j.publishedAt, j.employmentType)
  },
})

type LeverJob = { id: string; text: string; categories?: { location?: string; commitment?: string }; descriptionPlain?: string; lists?: { text?: string; content?: string }[]; additionalPlain?: string; createdAt?: number }
const lever = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Lever',
  boards,
  prefix: (b) => `https://jobs.lever.co/${b.token}/`,
  urlOf: (b, p) => `https://jobs.lever.co/${b.token}/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://api.lever.co/v0/postings/${b.token}?mode=json`)) as LeverJob[] | null
    if (!Array.isArray(d)) return { posts: [], complete: false }
    return { posts: d.filter((j) => inStates(j.categories?.location, b.states)).map((j) => ({ key: j.id, title: j.text, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as LeverJob
    const lists = (j.lists ?? []).map((l) => `${l.text ?? ''}\n${htmlToText(l.content ?? '')}`).join('\n')
    const text = [j.descriptionPlain ?? '', lists, j.additionalPlain ?? ''].filter(Boolean).join('\n').trim()
    return posting(b.employer, j.text, j.categories?.location ?? b.place, text, j.createdAt, j.categories?.commitment)
  },
})

export type SrListing = { id: string; name: string; location?: { city?: string; region?: string; fullLocation?: string }; releasedDate?: string; typeOfEmployment?: { label?: string } }
type SrDetail = { jobAd?: { sections?: Record<string, { title?: string; text?: string }> } }
export const srLocation = (l: SrListing['location']) => l?.fullLocation ?? [l?.city, l?.region].filter(Boolean).join(', ')
export const smartRecruiters = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'SmartRecruiters',
  boards,
  prefix: (b) => `https://jobs.smartrecruiters.com/${b.token}/`,
  urlOf: (b, p) => `https://jobs.smartrecruiters.com/${b.token}/${p.key}`,
  list: async (b, deadline) => {
    const posts: { key: string; title: string; data: SrListing }[] = []
    for (let offset = 0; ; offset += 100) {
      if (Date.now() > deadline) return { posts, complete: false }
      const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.token)}/postings?limit=100&offset=${offset}`)) as { totalFound?: number; content?: SrListing[] } | null
      if (!d?.content) return { posts, complete: false }
      for (const j of d.content) if (inStates(srLocation(j.location), b.states)) posts.push({ key: j.id, title: j.name, data: j })
      if (d.content.length < 100 || offset + 100 >= (d.totalFound ?? 0)) return { posts, complete: true }
    }
  },
  detail: async (b, p) => {
    const j = p.data as SrListing
    const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.token)}/postings/${j.id}`)) as SrDetail | null
    if (!d?.jobAd?.sections) return null
    const text = Object.values(d.jobAd.sections).map((s) => [s.title, htmlToText(s.text ?? '')].filter(Boolean).join('\n')).join('\n').trim()
    return posting(b.employer, j.name, srLocation(j.location) || b.place, text, j.releasedDate, j.typeOfEmployment?.label)
  },
})

const ukg = (boards: (UkgBoard & Local)[]): BoardAdapter<UkgBoard & Local> => localOnly({
  ...base,
  sourceName: 'UKG',
  boards,
  prefix: (b) => ukgUrl(b, ''),
  urlOf: (b, p) => ukgUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listUkg(b, deadline)
    return { posts: posts.filter((p) => inStates(ukgLocation(p.data as Parameters<typeof ukgLocation>[0]), b.states)), complete }
  },
  detail: detailUkg,
})

const oracle = (boards: (OracleBoard & Local)[]): BoardAdapter<OracleBoard & Local> => localOnly({
  ...base,
  sourceName: 'Oracle Recruiting',
  boards,
  prefix: (b) => oracleUrl(b, ''),
  urlOf: (b, p) => oracleUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listOracle(b, deadline)
    return { posts: posts.filter((p) => inStates((p.data as { PrimaryLocation?: string }).PrimaryLocation, b.states)), complete }
  },
  detail: detailOracle,
})

type CsodReqLite = { locations?: { city?: string; state?: string }[] }
const csod = (boards: (CsodBoard & Local)[]): BoardAdapter<CsodBoard & Local> => localOnly({
  ...base,
  sourceName: 'Cornerstone',
  boards,
  prefix: (b) => `https://${b.host}/ux/ats/careersite/${b.siteId}/home/requisition/`,
  urlOf: (b, p) => csodUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listCsod(b, deadline)
    const near = posts.filter((p) => (p.data as CsodReqLite).locations?.some((l) => inStates([l.city, l.state].filter(Boolean).join(', '), b.states)))
    return { posts: near, complete }
  },
  // detailCsod takes the first location; a job listed in several places is stamped with the first one in the board's states.
  detail: async (b, p) => {
    const r = p.data as CsodReqLite
    const local = r.locations?.find((l) => inStates([l.city, l.state].filter(Boolean).join(', '), b.states))
    const d = await detailCsod(b, local ? { ...p, data: { ...(p.data as object), locations: [local] } } : p)
    return d
  },
})

// BambooHR (https://<slug>.bamboohr.com/careers/list, JSON; robots.txt allows) and ADP Workforce Now's public career center (the
// readers the regional feeds use, regional-ats-core.ts). Both lists carry each job's city and state, so only local jobs are fetched.
const bamboo = (boards: (SlugBoard & Local)[]): BoardAdapter<SlugBoard & Local> => localOnly({
  ...base,
  sourceName: 'BambooHR',
  boards,
  prefix: (b) => bambooUrl(b, ''),
  urlOf: (b, p) => bambooUrl(b, p.key),
  list: async (b) => {
    const { posts, complete } = await listBamboo(b)
    return { posts: posts.filter((p) => { const j = p.data as BambooJob; return inStates(bambooLocation(j), b.states) || (!!j.isRemote && b.states.includes(NATIONAL)) }), complete }
  },
  detail: async (b, p) => bambooDetail(b, p.data as BambooJob),
})

const adp = (boards: (AdpBoard & Local)[]): BoardAdapter<AdpBoard & Local> => localOnly({
  ...base,
  sourceName: 'ADP Workforce Now',
  boards,
  prefix: (b) => adpUrl(b, ''),
  urlOf: (b, p) => adpUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listAdp(b, deadline)
    return { posts: posts.filter((p) => adpLocations(p.data as AdpJob).some((l) => inStates(l, b.states))), complete }
  },
  detail: async (b, p) => {
    const j = p.data as AdpJob
    return adpDetail(b, j, adpLocations(j).find((l) => inStates(l, b.states)) ?? b.place)
  },
})

// Paylocity. Its job addresses (/Recruiting/Jobs/Details/<id>) do not name the employer, so every Paylocity employer is read as
// ONE board: the feed archives rows under a board's url prefix that the board no longer lists, and per-employer boards sharing
// that prefix would archive each other's jobs. The list reads each employer's page in turn (two requests a second at most; the host
// serves no robots.txt) and is complete only when every page was read. Only jobs in the employer's states are kept.
type PaylocityEmployer = Local & { guid: string }
type PaylocityPost = PaylocityListing & { employer: string }
export type PaylocityBoard = Local & { employers: PaylocityEmployer[] }
const paylocity = (employers: PaylocityEmployer[]): BoardAdapter<PaylocityBoard> => ({
  ...base,
  sourceName: 'Paylocity',
  boards: employers.length ? [{ employer: 'Paylocity employers', place: 'United States', states: [NATIONAL], employers }] : [],
  prefix: () => paylocityJobUrl(''),
  urlOf: (_b, p) => paylocityJobUrl(p.key),
  list: async (b, deadline) => {
    const posts: { key: string; title: string; data: PaylocityPost }[] = []
    for (const e of b.employers) {
      if (Date.now() > deadline) return { posts, complete: false }
      const jobs = parsePaylocityList((await politeFetch(paylocityListUrl(e.guid), 500)) ?? '')
      if (!jobs) return { posts, complete: false }
      for (const j of jobs) if (inStates(j.location, e.states) || (j.remote && e.states.includes(NATIONAL))) posts.push({ key: j.id, title: j.title, data: { ...j, employer: e.employer } })
    }
    return { posts, complete: true }
  },
  detail: async (_b, p) => {
    const j = p.data as PaylocityPost
    const body = paylocityJobBody((await politeFetch(paylocityJobUrl(j.id), 500)) ?? '')
    return body ? posting(j.employer, j.title, j.location, htmlToText(body.html), j.postedAt, body.jobType) : null
  },
})

// Polite fetching for employer sites read page by page (iCIMS, career sites): at most one request per host at a time, spaced by
// the site's robots.txt crawl delay (1 second when it sets none, never more than 10; a site asking for more is not read).
const nextSlot = new Map<string, number>()
async function politeFetch(url: string, delayMs: number): Promise<string | null> {
  const host = new URL(url).hostname
  for (;;) {
    const at = nextSlot.get(host) ?? 0
    const now = Date.now()
    if (now >= at) { nextSlot.set(host, now + delayMs); break }
    await new Promise((r) => setTimeout(r, at - now))
  }
  return fetchText(url, 20_000)
}

const robotsCache = new Map<string, ReturnType<typeof parseRobots> | null>()
async function robotsFor(host: string) {
  if (!robotsCache.has(host)) {
    const txt = await fetchText(`https://${host}/robots.txt`, 15_000)
    robotsCache.set(host, txt == null ? parseRobots('') : parseRobots(txt))
  }
  return robotsCache.get(host)!
}
const delayFor = (r: ReturnType<typeof parseRobots>) => Math.max(1, r.crawlDelaySec ?? 1) * 1000
const MAX_CRAWL_DELAY_SEC = 10

/** With the job's own place in the board's states (iCIMS gives "US-CO-Denver"), from the list. */
type IcimsPost = IcimsListing & { place: string | null }
export const icims = (boards: (Local & { host: string })[]): BoardAdapter<Local & { host: string }> => localOnly({
  ...base,
  sourceName: 'iCIMS',
  boards,
  prefix: (b) => `https://${b.host}/jobs/`,
  urlOf: (b, p) => `https://${b.host}/jobs/${p.key}/job`,
  list: async (b, deadline) => {
    // Before robots.txt: past the deadline every remaining site would still cost a request (~2,200 career sites, 2026-12-23: 5 minutes over).
    if (Date.now() > deadline) return { posts: [], complete: false }
    const robots = await robotsFor(b.host)
    if (!robotsAllows(robots, '/jobs/search') || (robots.crawlDelaySec ?? 0) > MAX_CRAWL_DELAY_SEC) return { posts: [], complete: false }
    const posts: { key: string; title: string; data: IcimsPost }[] = []
    let pages = 1
    for (let pr = 0; pr < pages && pr < 60; pr++) {
      if (Date.now() > deadline) return { posts, complete: false }
      const html = await politeFetch(`https://${b.host}/jobs/search?pr=${pr}&in_iframe=1`, delayFor(robots))
      if (!html) return { posts, complete: false }
      if (pr === 0) pages = icimsPageCount(html)
      for (const j of parseIcimsList(html, b.host)) {
        const places = j.locations.map(icimsPlace)
        const place = places.find((p) => inStates(p, b.states)) ?? null
        // No location on the card (older layouts): the job page decides.
        if (place || places.length === 0) posts.push({ key: j.id, title: j.title, data: { ...j, place } })
      }
    }
    return { posts, complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as IcimsPost
    const robots = await robotsFor(b.host)
    const html = await politeFetch(`https://${b.host}/jobs/${j.id}/job?in_iframe=1`, delayFor(robots))
    const d = html ? parseJobPostingLd(html) : null
    if (!d) return null
    const location = j.place ?? d.location
    return { ...d, employer: b.employer, location, state: statesFromLocation(location).states[0] ?? null }
  },
})

// Career-site jobs already found to be outside the board's states, or not a fit, are not fetched again for 30 days
// (CompetitorFeedSkip). The list carries no location, so without this each run would re-read the same pages.
const SKIP_FOR_MS = 30 * 86_400_000
const titleFromPath = (url: string) => {
  const last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? ''
  return /[a-z]{3,}/i.test(last) && !/^\d+$/.test(last) ? decodeURIComponent(last).replace(/[-_]+/g, ' ').trim() : ''
}
async function skippedUrls(prefix: string): Promise<Set<string>> {
  const rows = await prisma.competitorFeedSkip.findMany({
    where: { url: { gte: prefix, lt: prefix + '\uffff' }, seenAt: { gt: new Date(Date.now() - SKIP_FOR_MS) } },
    select: { url: true },
  })
  return new Set(rows.map((r) => r.url))
}
async function skip(url: string, reason: string) {
  await prisma.competitorFeedSkip.upsert({ where: { url }, create: { url, reason }, update: { reason, seenAt: new Date() } }).catch(() => {})
}

const MAX_SITEMAPS = 20
export const careerSite = (boards: (Local & { host: string })[]): BoardAdapter<Local & { host: string }> => ({
  ...base,
  sourceName: 'Career site',
  boards,
  prefix: (b) => `https://${b.host}/`,
  urlOf: (_b, p) => p.key,
  list: async (b, deadline) => {
    // Before robots.txt: past the deadline every remaining site would still cost a request (~2,200 career sites, 2026-12-23: 5 minutes over).
    if (Date.now() > deadline) return { posts: [], complete: false }
    const robots = await robotsFor(b.host)
    if (robots.disallowAll || (robots.crawlDelaySec ?? 0) > MAX_CRAWL_DELAY_SEC) return { posts: [], complete: false }
    const delay = delayFor(robots)
    const roots = robots.sitemaps.filter((u) => { try { return new URL(u).hostname.toLowerCase() === b.host } catch { return false } })
    const queue = roots.length ? roots.map((u) => u.replace(/^http:/, 'https:')) : [`https://${b.host}/sitemap.xml`]
    const urls = new Set<string>()
    let read = 0
    while (queue.length && read < MAX_SITEMAPS) {
      if (Date.now() > deadline) return { posts: [], complete: false }
      const xml = await politeFetch(queue.shift()!, delay)
      read++
      if (!xml) continue
      const kids = sitemapChildren(xml)
      if (kids.length) queue.push(...kids.filter((k) => { try { return new URL(k).hostname.toLowerCase() === b.host } catch { return false } }))
      else careerSiteJobUrls(xml, b.host).forEach((u) => urls.add(u))
    }
    if (urls.size === 0) return { posts: [], complete: false }
    const skipped = await skippedUrls(`https://${b.host}/`)
    const posts = [...urls]
      .filter((u) => !skipped.has(u) && robotsAllows(robots, new URL(u).pathname))
      .map((u) => ({ key: u, title: titleFromPath(u) }))
    return { posts, complete: true }
  },
  detail: async (b, p) => {
    const robots = await robotsFor(b.host)
    const html = await politeFetch(p.key, delayFor(robots))
    const d = html ? parseJobPostingLd(html) : null
    if (!d) { await skip(p.key, 'no_job_data'); return null }
    if (!worthFetching(d.title)) { await skip(p.key, 'title'); return null }
    if (!inStates(d.location, b.states)) { await skip(p.key, 'outside_states'); return null }
    return { ...d, employer: b.employer, state: d.state ?? statesFromLocation(d.location).states[0] ?? null }
  },
  // A sitemap without titles: an empty title is fetched and judged on the page.
  worth: (title) => title === '' || worthFetching(title),
})

/**
 * Jobs of an employer matched to our company carry our company's name, so they join that company rather than a new one spelled
 * as the board spells it ("CVSHealth"). One read of the matched companies' names (a few hundred rows, ~60 B each).
 */
async function withOurCompanyNames<R extends { name: string; companyId: string | null }>(rows: R[]): Promise<R[]> {
  const ids = [...new Set(rows.map((r) => r.companyId).filter((id): id is string => !!id))]
  if (ids.length === 0) return rows
  const companies = await prisma.company.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  const nameOf = new Map(companies.map((c) => [c.id, c.name]))
  return rows.map((r) => (r.companyId && nameOf.get(r.companyId) ? { ...r, name: nameOf.get(r.companyId)! } : r))
}

export interface EmployerBoardsBySystem {
  workday: (WorkdayBoard & Local)[]
  greenhouse: (Local & { token: string })[]
  lever: (Local & { token: string })[]
  ashby: (Local & { token: string })[]
  smartrecruiters: (Local & { token: string })[]
  ukg: (UkgBoard & Local)[]
  oracle: (OracleBoard & Local)[]
  csod: (CsodBoard & Local)[]
  icims: (Local & { host: string })[]
  careersite: (Local & { host: string })[]
  bamboohr: (SlugBoard & Local)[]
  adp: (AdpBoard & Local)[]
  paylocity: PaylocityEmployer[]
}

/**
 * The employer boards to read, one per (system, key) however many competitor boards list the employer, with the union of
 * those boards' states. Pure, so the grouping is tested without a database.
 */
export function groupEmployerBoards(rows: { name: string; system: string | null; systemKey: string | null; states: string[] }[]): EmployerBoardsBySystem {
  const merged = new Map<string, { system: JobSystem; key: string; name: string; states: Set<string> }>()
  for (const r of rows) {
    if (!r.system || !r.systemKey) continue
    const id = `${r.system}|${r.systemKey}`
    const m = merged.get(id) ?? { system: r.system as JobSystem, key: r.systemKey, name: r.name, states: new Set<string>() }
    // A national board (no states) makes the employer national; national takes in every state, so the rest are dropped.
    if (r.states.length === 0 || m.states.has(NATIONAL)) m.states = new Set([NATIONAL])
    else r.states.forEach((s) => m.states.add(s))
    merged.set(id, m)
  }
  const out: EmployerBoardsBySystem = { workday: [], greenhouse: [], lever: [], ashby: [], smartrecruiters: [], ukg: [], oracle: [], csod: [], icims: [], careersite: [], bamboohr: [], adp: [], paylocity: [] }
  for (const m of merged.values()) {
    const states = m.states.has(NATIONAL) ? [NATIONAL] : [...m.states].sort()
    const local: Local = { employer: m.name, place: 'United States', states }
    const k = m.key.split('|')
    switch (m.system) {
      case 'workday': if (k.length === 2) out.workday.push({ host: k[0], site: k[1], ...local }); break
      case 'greenhouse': out.greenhouse.push({ token: m.key, ...local }); break
      case 'lever': out.lever.push({ token: m.key, ...local }); break
      case 'ashby': out.ashby.push({ token: m.key, ...local }); break
      case 'smartrecruiters': out.smartrecruiters.push({ token: m.key, ...local }); break
      case 'ukg': if (k.length === 3) out.ukg.push({ host: k[0], tenant: k[1], guid: k[2], ...local }); break
      case 'oracle': if (k.length === 2) out.oracle.push({ host: k[0], site: k[1], ...local }); break
      case 'csod': if (k.length === 3 && /^\d+$/.test(k[2])) out.csod.push({ host: k[0], corp: k[1], siteId: Number(k[2]), ...local }); break
      case 'icims': out.icims.push({ host: m.key, ...local }); break
      case 'careersite': out.careersite.push({ host: m.key, ...local }); break
      case 'paylocity': if (/^[0-9a-f-]{36}$/.test(m.key)) out.paylocity.push({ guid: m.key, ...local }); break
      case 'bamboohr': out.bamboohr.push({ slug: m.key, ...local }); break
      case 'adp': if (k[0]) out.adp.push({ cid: k[0], ...(k[1] ? { ccId: k[1] } : {}), ...local }); break
      default: break
    }
  }
  return out
}

export type CompetitorEmployerFeedResult = Record<Exclude<keyof EmployerBoardsBySystem, 'paylocity'>, BoardFeedResult>

/** Reads every identified employer's own job system (about 6 minutes at most). */
export async function runCompetitorBoardEmployerFeed(onStage: (stage: string) => unknown = () => undefined): Promise<CompetitorEmployerFeedResult> {
  const rows = await prisma.competitorBoardEmployer.findMany({
    where: { jobCount: { gt: 0 }, system: { in: READABLE_SYSTEMS } },
    select: { name: true, system: true, systemKey: true, companyId: true, board: { select: { states: true } } },
    take: 5000,
  })
  await prisma.competitorFeedSkip.deleteMany({ where: { seenAt: { lt: new Date(Date.now() - SKIP_FOR_MS) } } })
  const g = groupEmployerBoards((await withOurCompanyNames(rows)).map((r) => ({ name: r.name, system: r.system, systemKey: r.systemKey, states: r.board.states })))
  const small = { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }
  const [greenhouseR, leverR, ashbyR, smartR, ukgR, oracleR, csodR, bambooR, adpR] = await Promise.all([
    runBoardFeed(greenhouse(g.greenhouse), small),
    runBoardFeed(lever(g.lever), small),
    runBoardFeed(ashby(g.ashby), small),
    runBoardFeed(smartRecruiters(g.smartrecruiters), { ...small, listBudgetMs: 60_000, totalBudgetMs: 90_000, maxNew: 300 }),
    runBoardFeed(ukg(g.ukg), small),
    runBoardFeed(oracle(g.oracle), small),
    runBoardFeed(csod(g.csod), small),
    runBoardFeed(bamboo(g.bamboohr), small),
    runBoardFeed(adp(g.adp), small),
  ])
  await onStage('job systems with a list read')
  // Page-by-page sites next, side by side (each host is spaced by its own crawl delay), then Workday with the rest of the time.
  const [icimsR, careerSiteR] = await Promise.all([
    runBoardFeed(icims(g.icims), { listBudgetMs: 70_000, totalBudgetMs: 110_000, maxNew: 250 }),
    runBoardFeed(careerSite(g.careersite), { listBudgetMs: 60_000, totalBudgetMs: 110_000, maxNew: 300 }),
  ])
  await onStage('iCIMS and career sites read')
  const workdayR = await runBoardFeed(workday(g.workday), { listBudgetMs: 70_000, totalBudgetMs: 120_000, maxNew: 400 })
  return { workday: workdayR, greenhouse: greenhouseR, lever: leverR, ashby: ashbyR, smartrecruiters: smartR, ukg: ukgR, oracle: oracleR, csod: csodR, icims: icimsR, careersite: careerSiteR, bamboohr: bambooR, adp: adpR }
}

/**
 * Paylocity, daily (competitor-board-trace cron, after tracing): one request per job for its text, so it gets its own time
 * rather than the weekly run's. Database: one read of the Paylocity employers (tens of rows), one url-prefix range read of our
 * Paylocity rows (~150 B each, hundreds), and the new rows written.
 */
export async function runPaylocityEmployerFeed(budgetMs: number): Promise<BoardFeedResult> {
  const rows = await prisma.competitorBoardEmployer.findMany({
    where: { jobCount: { gt: 0 }, system: 'paylocity' },
    select: { name: true, system: true, systemKey: true, companyId: true, board: { select: { states: true } } },
    take: 2000,
  })
  const g = groupEmployerBoards((await withOurCompanyNames(rows)).map((r) => ({ name: r.name, system: r.system, systemKey: r.systemKey, states: r.board.states })))
  return runBoardFeed(paylocity(g.paylocity), { listBudgetMs: Math.round(budgetMs * 0.5), totalBudgetMs: budgetMs, maxNew: 300 })
}
