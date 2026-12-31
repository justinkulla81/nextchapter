import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, dedupeKey, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { BOARD_REVIVE_REASONS } from '@/lib/jobs/board-revive-rules'
import { parseJobPostingLd } from '@/lib/jobs/gov-feed-core'
import {
  failedReadVerdict, isPassingFailure, PASSING_FAILURE_RETRY_MS,
  ashbyJobs, bambooCompanyName, bambooDetail, bambooJobs, ashbyBoardPrefixes, BOARD_OPEN_JOBS_CAP_DEFAULT, boardLanes, mostCommonName, breezyJobs, FEED_SYSTEMS, greenhouseJobs, isJobSystemName, leverJobs, nameFromTitle, nextReadDelayMs,
  dayforceJobs, dayforceKnownName, paylocityJobs, recruiteeJobs, ripplingCompanyName, ripplingDetail, ripplingJobs, smartRecruitersJobs, smartRecruitersText, teamtailorJobs,
  newRowsAllowed, type BoardJob, type BoardSystem,
} from '@/lib/jobs/board-discovery-rules'

// The discovered-board feed (2026-12-20). Board discovery (src/lib/jobs/board-discovery.ts) finds employers' Greenhouse, Lever, Ashby
// and SmartRecruiters boards (and, from 2026-12-21, Recruitee, BambooHR, Breezy, Teamtailor, Rippling and Paylocity) in Common Crawl's index; this feed reads them through each system's public job API, the boards due first
// (a live board once a day, an empty one weekly, one that did not answer monthly). For each board:
//   - jobs we already hold under any of the job's addresses (the crawler stores the board's page or the employer's own) are confirmed;
//   - new US jobs pass the same import screen and feed rules as every feed, and are added unless we hold the same employer and title
//     from another source, up to DISCOVERED_MAX_NEW_PER_RUN a run;
//   - when the board was read whole, our own rows it no longer lists are archived;
//   - a row closed only for age ('expired', 'aged_out') that the board still lists is reopened.
// Database reads per run: up to 500 DiscoveredBoard rows (~150 B; up to 180 Paylocity, the rest the other systems), each board's held rows by address (id, url, archivedAt, addedBy,
// ~150 B; a few thousand a run) and a title check for boards with new jobs = about 2-3 MB a run, 24 runs a day = under 0.08 GB a day.

const ADDED_BY = 'discovered_board_feed'
const BUDGET_MS = 235_000
const BOARDS_PER_RUN = 500
const OTHER_BOARDS_MIN = 150
// Systems read at a set pace (PACED_HOSTS) get one worker of their own and at most this many boards a run, so the pace does not hold
// up the other seven workers: on 2026-12-29, with Paylocity paced, every worker waited on its slots and runs read 50-100 boards of 500.
// One worker at 1 s a request reads about 200 in the run's budget.
// Rippling takes two requests a board (the list and one job for the employer's name), so about 100 fit; in the general lane its
// boards never came up behind older boards of other systems (none of 1,554 read by 2026-12-30).
const TEAMTAILOR_PAGE = 100
const TEAMTAILOR_MAX_PAGES = 5
// Recruitee (2026-12-31): each company has its own subdomain, but the limit is across all of them; about 75 boards a run answered 429
// with 8 workers reading at once, and each 429 was taken for a dead board (533 on 2026-12-30). One lane, one request a second.
const PACED_SYSTEMS: Record<string, number> = { paylocity: 180, rippling: 100, dayforce: 100, recruitee: 150 }
// The owner asked to be consulted before the board passes about 600k open jobs (crawlers re-rendering job pages cost egress).
// New rows stop at this size; confirming and archiving go on. Raise BOARD_OPEN_JOBS_CAP in Vercel once the owner agrees.

// The planner's estimate of open rows: one EXPLAIN, no rows read.
async function openJobsEstimate(): Promise<number | null> {
  try {
    const r = await prisma.$queryRawUnsafe<{ 'QUERY PLAN': { Plan: { 'Plan Rows': number } }[] }[]>(
      'EXPLAIN (FORMAT JSON) SELECT 1 FROM "ExclusiveJobPosting" WHERE "archivedAt" IS NULL',
    )
    const n = r[0]?.['QUERY PLAN']?.[0]?.Plan?.['Plan Rows']
    return typeof n === 'number' ? n : null
  } catch { return null }
}

// Jobs listed without their text (SmartRecruiters, BambooHR, Breezy, Rippling, Paylocity) cost one request each for it.
const DETAILS_PER_RUN = 1500
const SMART_MAX_PAGES = 20

const SOURCE_NAME: Record<string, string> = {
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters', recruitee: 'Recruitee', bamboohr: 'BambooHR',
  breezy: 'Breezy', teamtailor: 'Teamtailor', rippling: 'Rippling', paylocity: 'Paylocity', dayforce: 'Dayforce',
}

export interface DiscoveredFeedResult {
  boards: number
  boardsRead: number
  boardsLive: number
  boardsDead: number
  boardsThrottled: number
  boardsRetry: number
  /** The HTTP status of each failed read, by system ("recruitee 404": 3), so a wave of dead boards shows its cause. */
  failedStatuses: Record<string, number>
  listed: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  openJobsEstimate: number | null
  created: number
  skippedByScreen: number
  skippedHeldElsewhere: number
  skippedNoName: number
  stoppedAtBudget: boolean
}

// Paylocity answers HTTP 429 to Vercel's shared addresses when its pages are read by 8 workers at once (probed 2026-12-28 from iad1: 6 of
// the first 25 requests in one second), and the reader took each 429 for a dead board: 8,328 of 8,674 boards were marked dead. Its
// host is now read one request at a time, a second apart, and a 429 from any host ends that host's reads for the run without marking
// a board dead: the board stays due for the next run.
// Hosts that answer 429 to our servers when 8 workers read them at once: one request per gap. api.rippling.com refused a whole run's
// 450 boards on 2026-12-29 (2 requests a board: the list and one job for the employer's name).
const PACED_HOSTS: Record<string, number> = { 'recruiting.paylocity.com': 1000, 'api.rippling.com': 1000, 'jobs.dayforcehcm.com': 500, 'recruitee.com': 1000 }
const nextSlot = new Map<string, number>()
const throttled = new Set<string>()

/** The host a pace and a 429 apply to: a system whose companies each have a subdomain is limited as one host. */
function hostOf(url: string): string {
  let host = ''
  try { host = new URL(url).host } catch { return '' }
  return host.endsWith('.recruitee.com') ? 'recruitee.com' : host
}

/** Waits for the host's next slot. False when the host answered 429 earlier in this run. */
async function pace(url: string): Promise<boolean> {
  const host = hostOf(url)
  if (throttled.has(host)) return false
  const gap = PACED_HOSTS[host]
  if (!gap) return true
  const now = Date.now()
  const at = Math.max(now, nextSlot.get(host) ?? 0)
  nextSlot.set(host, at + gap)
  if (at > now) await new Promise((r) => setTimeout(r, at - now))
  return !throttled.has(host)
}

/** status is the last HTTP status seen, 0 when no answer came (timeout, network error, unreadable body). */
async function getJson(url: string): Promise<{ ok: boolean; data: unknown; throttled?: boolean; status: number }> {
  let status = 0
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!await pace(url)) return { ok: false, data: null, throttled: true, status }
    try {
      status = 0
      const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
      status = r.status
      if (r.ok) {
        try { return { ok: true, data: await r.json(), status } } catch { return { ok: false, data: null, status: 0 } }
      }
      if (r.status === 429) { throttled.add(hostOf(url)); return { ok: false, data: null, throttled: true, status } }
      if (r.status === 404 || r.status === 410 || r.status === 400) return { ok: false, data: null, status }
    } catch {
      // retried once
    }
  }
  return { ok: false, data: null, status }
}

async function getPage(url: string): Promise<{ text: string | null; throttled: boolean; status: number }> {
  if (!await pace(url)) return { text: null, throttled: true, status: 0 }
  try {
    const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) })
    if (r.status === 429) { throttled.add(hostOf(url)); return { text: null, throttled: true, status: 429 } }
    return { text: r.ok ? await r.text() : null, throttled: false, status: r.status }
  } catch {
    return { text: null, throttled: false, status: 0 }
  }
}

async function getText(url: string): Promise<string | null> {
  return (await getPage(url)).text
}

async function pageTitleName(url: string): Promise<string | null> {
  return nameFromTitle(await getText(url))
}

/**
 * The employer our own rows give a board's jobs (most common name among up to 40 rows under its addresses), for a board whose page
 * gives no name: Ashby's board pages answer 404 to programs and a hidden Lever board's page does too, while their job APIs list the
 * jobs (2026-12-29: Saronic, Form Energy, PostHog filed empty for want of a name). One bounded url-range read (~40 rows, ~60 B).
 */
async function nameFromOurRows(prefixes: string[]): Promise<string | null> {
  const names: (string | null)[] = []
  for (const prefix of [...new Set(prefixes)]) {
    const rows = await prisma.exclusiveJobPosting.findMany({ where: { url: { gte: prefix, lt: prefix + '\uffff' } }, select: { companyName: true }, take: 40 })
    names.push(...rows.map((r) => r.companyName))
  }
  return mostCommonName(names)
}

/** The text of a job its board lists without it, read from the job's own record or page. Empty when it could not be read. */
async function jobDetail(b: Board, j: BoardJob): Promise<void> {
  switch (b.system as BoardSystem) {
    case 'smartrecruiters': {
      const company = /jobs\.smartrecruiters\.com\/([^/]+)\//.exec(j.url)?.[1] ?? b.key
      const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${company}/postings/${j.id}`)
      j.posting.description = smartRecruitersText(d.data as Parameters<typeof smartRecruitersText>[0])
      return
    }
    case 'bamboohr': {
      const d = bambooDetail((await getJson(`https://${b.key}.bamboohr.com/careers/${j.id}/detail`)).data as Parameters<typeof bambooDetail>[0])
      j.posting.description = d.text
      j.posting.postedAt = d.postedAt ?? j.posting.postedAt
      return
    }
    case 'rippling': {
      const d = ripplingDetail((await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${b.key}/jobs/${j.id}`)).data as Parameters<typeof ripplingDetail>[0])
      j.posting.description = d.text
      j.posting.postedAt = d.postedAt
      j.posting.employmentType = d.employmentType
      return
    }
    case 'breezy':
    case 'paylocity': {
      const ld = parseJobPostingLd((await getText(j.url)) ?? '')
      j.posting.description = ld?.description ?? ''
      j.posting.postedAt = j.posting.postedAt ?? ld?.postedAt ?? null
      j.posting.employmentType = j.posting.employmentType ?? ld?.employmentType ?? null
      return
    }
    default:
  }
}

/**
 * An archived row the board's list brings back: our own, or any row closed only for age ('expired', 'aged_out': the bulk import's
 * 30-day expiry and the crawler's age-out closed ~110k still-listed jobs on Dec 18-20, 2026, and their address keeps a new row out).
 */
function reopenable(r: { addedBy: string | null; closeReason: string | null }): boolean {
  return r.addedBy === ADDED_BY || (BOARD_REVIVE_REASONS as readonly (string | null)[]).includes(r.closeReason)
}

type Board = { id: string; system: string; key: string; employer: string | null; usJobs: number | null; failures: number }
type Read = { ok: boolean; complete: boolean; jobs: BoardJob[]; total: number; employer: string | null; ownPrefix: string; throttled?: boolean; transient?: boolean; status?: number }

/** One board's US jobs, read through its system's public API. */
async function readBoard(b: Board, deadline: number): Promise<Read> {
  // A board that did not answer (timeout, 5xx) is not dead: Recruitee filed 725 live boards dead in three hours on 2026-12-22.
  const fail = (ownPrefix: string, status?: number): Read => ({ ok: false, complete: false, jobs: [], total: 0, employer: b.employer, ownPrefix, transient: status != null && isPassingFailure(status), status })
  switch (b.system as BoardSystem) {
    case 'greenhouse': {
      const own = `https://job-boards.greenhouse.io/${b.key}/`
      const r = await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.key}/jobs?content=true`)
      if (!r.ok) return fail(own, r.status)
      const d = r.data as { jobs?: { company_name?: string }[] }
      const name = b.employer ?? d.jobs?.find((j) => j.company_name)?.company_name ?? null
      const jobs = name ? greenhouseJobs(b.key, r.data as Parameters<typeof greenhouseJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: d.jobs?.length ?? 0, employer: name, ownPrefix: own }
    }
    case 'lever': {
      const own = `https://jobs.lever.co/${b.key}/`
      const r = await getJson(`https://api.lever.co/v0/postings/${b.key}?mode=json`)
      if (!r.ok || !Array.isArray(r.data)) return fail(own, r.status)
      const name = b.employer ?? (r.data.length
        ? (await pageTitleName(`https://jobs.lever.co/${b.key}`)) ?? (await nameFromOurRows([`https://jobs.lever.co/${b.key}/`]))
        : null)
      const jobs = name ? leverJobs(b.key, r.data as Parameters<typeof leverJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: r.data.length, employer: name, ownPrefix: own }
    }
    case 'ashby': {
      const own = `https://jobs.ashbyhq.com/${b.key}/`
      const r = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.key)}`)
      if (!r.ok) return fail(own, r.status)
      const d = r.data as { jobs?: unknown[] }
      const name = b.employer ?? (d.jobs?.length
        ? (await pageTitleName(`https://jobs.ashbyhq.com/${encodeURIComponent(b.key)}`))
          ?? (await nameFromOurRows(ashbyBoardPrefixes(b.key, d.jobs as { jobUrl?: string }[] | undefined)))
        : null)
      const jobs = name ? ashbyJobs(b.key, r.data as Parameters<typeof ashbyJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: d.jobs?.length ?? 0, employer: name, ownPrefix: own }
    }
    case 'smartrecruiters': {
      const jobs: BoardJob[] = []
      let total = 0
      let complete = false
      for (let page = 0; page < SMART_MAX_PAGES; page++) {
        if (Date.now() > deadline) break
        const r = await getJson(`https://api.smartrecruiters.com/v1/companies/${b.key}/postings?country=us&limit=100&offset=${page * 100}`)
        if (!r.ok) return page === 0 ? fail(`https://jobs.smartrecruiters.com/${b.key}/`, r.status) : { ok: true, complete: false, jobs, total, employer: b.employer, ownPrefix: `https://jobs.smartrecruiters.com/${b.key}/` }
        const d = r.data as { totalFound?: number; content?: unknown[] }
        total = d.totalFound ?? 0
        jobs.push(...smartRecruitersJobs(d as Parameters<typeof smartRecruitersJobs>[0]))
        if (!d.content?.length || (page + 1) * 100 >= total) { complete = true; break }
      }
      const employer = b.employer ?? jobs[0]?.posting.employer ?? null
      const identifier = /jobs\.smartrecruiters\.com\/([^/]+)\//.exec(jobs[0]?.url ?? '')?.[1] ?? b.key
      return { ok: true, complete, jobs, total, employer, ownPrefix: `https://jobs.smartrecruiters.com/${identifier}/` }
    }
    case 'recruitee': {
      const own = `https://${b.key}.recruitee.com/o/`
      const r = await getJson(`https://${b.key}.recruitee.com/api/offers/`)
      if (r.throttled) return { ...fail(own), throttled: true }
      if (!r.ok) return fail(own, r.status)
      const d = r.data as Parameters<typeof recruiteeJobs>[1]
      const jobs = recruiteeJobs(b.key, d)
      return { ok: true, complete: true, jobs, total: d?.offers?.length ?? 0, employer: b.employer ?? jobs[0]?.posting.employer ?? null, ownPrefix: own }
    }
    case 'bamboohr': {
      const own = `https://${b.key}.bamboohr.com/careers/`
      const r = await getJson(`https://${b.key}.bamboohr.com/careers/list`)
      if (!r.ok) return fail(own, r.status)
      const d = r.data as { result?: unknown[] }
      // The page title is "BambooHR" on every board: read as the name until 2026-12-29, it put 5,058 jobs of ~1,640 employers under BambooHR.
      const known = isJobSystemName(b.employer) ? null : b.employer
      const name = known ?? (d.result?.length ? bambooCompanyName((await getJson(`https://${b.key}.bamboohr.com/careers/company-info`)).data as Parameters<typeof bambooCompanyName>[0]) : null)
      const jobs = name ? bambooJobs(b.key, r.data as Parameters<typeof bambooJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: d.result?.length ?? 0, employer: name, ownPrefix: own }
    }
    case 'breezy': {
      const own = `https://${b.key}.breezy.hr/p/`
      const r = await getJson(`https://${b.key}.breezy.hr/json`)
      if (!r.ok || !Array.isArray(r.data)) return fail(own, r.status)
      const jobs = breezyJobs(r.data as Parameters<typeof breezyJobs>[0])
      const employer = b.employer ?? jobs.find((j) => j.posting.employer)?.posting.employer ?? null
      if (employer) jobs.forEach((j) => { j.posting.employer = j.posting.employer || employer })
      return { ok: true, complete: true, jobs, total: r.data.length, employer, ownPrefix: own }
    }
    case 'teamtailor': {
      const own = `https://${b.key}.teamtailor.com/jobs/`
      const rss = await getPage(`https://${b.key}.teamtailor.com/jobs.rss`)
      const xml = rss.text
      if (xml == null || !/<rss\b/.test(xml)) return fail(own, rss.status)
      const t = teamtailorJobs(xml)
      let total = (xml.match(/<item>/g) ?? []).length
      // The feed holds 100 jobs; ?offset= gives the next 100 (42 boards stopped at exactly 100 on 2026-12-30).
      let complete = total < TEAMTAILOR_PAGE
      for (let page = 1; !complete && page < TEAMTAILOR_MAX_PAGES && Date.now() < deadline; page++) {
        const next = (await getPage(`https://${b.key}.teamtailor.com/jobs.rss?offset=${page * TEAMTAILOR_PAGE}`)).text
        if (next == null || !/<rss\b/.test(next)) break
        const n = (next.match(/<item>/g) ?? []).length
        const seen = new Set(t.jobs.map((j) => j.id))
        t.jobs.push(...teamtailorJobs(next).jobs.filter((j) => !seen.has(j.id)))
        total += n
        if (n < TEAMTAILOR_PAGE) complete = true
      }
      const employer = b.employer ?? t.employer
      if (employer) t.jobs.forEach((j) => { j.posting.employer = employer })
      return { ok: true, complete, jobs: t.jobs, total, employer, ownPrefix: own }
    }
    case 'rippling': {
      const own = `https://ats.rippling.com/${b.key}/jobs/`
      const r = await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${b.key}/jobs`)
      if (r.throttled) return { ...fail(own), throttled: true }
      if (!r.ok || !Array.isArray(r.data)) return fail(own, r.status)
      const list = r.data as { uuid?: string }[]
      // The board page (ats.rippling.com) answers Cloudflare's 403 challenge, so its <title> never gave a name and every board read
      // empty (1,453 of 1,554 on 2026-12-28). The job's own record names the company.
      const first = list.find((j) => j.uuid)?.uuid
      const name = b.employer
        ?? (first ? ripplingCompanyName((await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${b.key}/jobs/${first}`)).data as Parameters<typeof ripplingCompanyName>[0]) : null)
      const jobs = name ? ripplingJobs(b.key, r.data as Parameters<typeof ripplingJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: new Set(list.map((j) => j.uuid)).size, employer: name, ownPrefix: own }
    }
    case 'paylocity': {
      // The job pages share one prefix across companies, so a board has no address of its own: nothing is archived by prefix.
      const page = await getPage(`https://recruiting.paylocity.com/Recruiting/Jobs/All/${b.key}`)
      if (page.throttled) return { ...fail(''), throttled: true }
      const html = page.text
      if (html == null || !/pageData\s*=/.test(html)) return fail('', page.status)
      const p = paylocityJobs(html)
      const employer = b.employer ?? p.employer
      if (employer) p.jobs.forEach((j) => { j.posting.employer = employer })
      return { ok: true, complete: true, jobs: p.jobs, total: p.total, employer, ownPrefix: '' }
    }
    case 'dayforce': {
      const [ns, board] = b.key.split('/')
      const own = `https://jobs.dayforcehcm.com/en-US/${ns}/${board}/jobs/`
      if (!ns || !board) return fail(own)
      const jobs: BoardJob[] = []
      let total = 0
      let complete = false
      let name: string | null = dayforceKnownName(ns, b.employer)
      for (let page = 0; page < DAYFORCE_MAX_PAGES; page++) {
        if (Date.now() > deadline) break
        const r = await dayforceSearch(ns, board, page * 25)
        if (r.throttled) return page === 0 ? { ...fail(own), throttled: true } : { ok: true, complete: false, jobs, total, employer: name, ownPrefix: own }
        if (!r.ok) return page === 0 ? fail(own, r.status) : { ok: true, complete: false, jobs, total, employer: name, ownPrefix: own }
        const d = r.data as { maxCount?: number; jobPostings?: unknown[] }
        total = d.maxCount ?? 0
        if (page === 0 && total > 0 && !name) name = (await nameFromOurRows([own])) ?? (await dayforceSiteName(ns, board))
        if (!name) break
        jobs.push(...dayforceJobs(b.key, d as Parameters<typeof dayforceJobs>[1], name))
        if (!d.jobPostings?.length || (page + 1) * 25 >= total) { complete = true; break }
      }
      return { ok: true, complete: complete || total === 0, jobs, total, employer: name, ownPrefix: own }
    }
    default:
      return fail('')
  }
}

// ---- Dayforce ------------------------------------------------------------------------------------------------------------------
// The board page loads its jobs from /api/geo/<namespace>/jobposting/search, a POST that carries the site's anti-forgery token (from
// /api/auth/csrf, with its cookie), as the page itself does. No sign-in. One token a run, shared by every board.
const DAYFORCE = 'https://jobs.dayforcehcm.com'
const DAYFORCE_MAX_PAGES = 40
let dayforceToken: Promise<{ token: string; cookie: string } | null> | null = null

function dayforceCsrf(): Promise<{ token: string; cookie: string } | null> {
  dayforceToken ??= (async () => {
    try {
      const r = await fetch(`${DAYFORCE}/api/auth/csrf`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
      if (!r.ok) return null
      const token = ((await r.json()) as { csrfToken?: string }).csrfToken
      const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
      return token ? { token, cookie } : null
    } catch {
      return null
    }
  })()
  return dayforceToken
}

async function dayforceSearch(ns: string, board: string, offset: number): Promise<{ ok: boolean; data: unknown; throttled?: boolean; status: number }> {
  const url = `${DAYFORCE}/api/geo/${encodeURIComponent(ns)}/jobposting/search`
  if (!await pace(url)) return { ok: false, data: null, throttled: true, status: 0 }
  const csrf = await dayforceCsrf()
  if (!csrf) return { ok: false, data: null, status: 0 }
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf.token, Cookie: csrf.cookie },
      body: JSON.stringify({ clientNamespace: ns, jobBoardCode: board, cultureCode: 'en-US', distanceUnit: 0, paginationStart: offset }),
      signal: AbortSignal.timeout(30_000),
    })
    if (r.status === 429) { throttled.add(hostOf(url)); return { ok: false, data: null, throttled: true, status: 429 } }
    if (!r.ok) return { ok: false, data: null, status: r.status }
    try { return { ok: true, data: await r.json(), status: r.status } } catch { return { ok: false, data: null, status: 0 } }
  } catch {
    return { ok: false, data: null, status: 0 }
  }
}

/** The short client name Dayforce's board page gives (`candidateCorrespondenceClientName`, "ACV"), when our own rows give none. */
async function dayforceSiteName(ns: string, board: string): Promise<string | null> {
  const html = await getText(`${DAYFORCE}/en-US/${ns}/${board}`)
  const n = /"candidateCorrespondenceClientName":"([^"]{2,80})"/.exec(html ?? '')?.[1]?.trim()
  return n && !isJobSystemName(n) ? n : null
}

export async function runDiscoveredBoardFeed(now = new Date(), opts: { boards?: Board[] } = {}): Promise<DiscoveredFeedResult> {
  const started = Date.now()
  throttled.clear()
  nextSlot.clear()
  dayforceToken = null
  const paced = Object.keys(PACED_SYSTEMS)
  const due = { status: { in: ['new', 'live', 'empty', 'dead'] }, failures: { lt: 4 }, nextReadAt: { lte: now } }
  const select = { id: true, system: true, key: true, employer: true, usJobs: true, failures: true } as const
  // Boards never read come first, then the most overdue: with ~10,000 reads due a day against ~5,300 a run budget allows (2026-12-30),
  // oldest-first alone left 791 Recruitee and all 1,554 Rippling boards waiting behind daily re-reads of live boards.
  const take = async (where: object, n: number) => {
    const fresh = await prisma.discoveredBoard.findMany({ where: { ...where, ...due, status: 'new' }, select, orderBy: { nextReadAt: 'asc' }, take: n })
    const rest = fresh.length < n
      ? await prisma.discoveredBoard.findMany({ where: { ...where, ...due, status: { in: ['live', 'empty', 'dead'] } }, select, orderBy: { nextReadAt: 'asc' }, take: n - fresh.length })
      : []
    return [...fresh, ...rest]
  }
  let boards = opts.boards
  if (!boards) {
    const pacedBoards = (await Promise.all(paced.map((system) => take({ system }, PACED_SYSTEMS[system])))).flat()
    // The other systems get what the paced lanes leave of the run, and never fewer than OTHER_BOARDS_MIN: the paced caps add up to more
    // than a run once every paced system has a backlog.
    const others = await take({ system: { in: FEED_SYSTEMS.filter((x) => !paced.includes(x)) } }, Math.max(OTHER_BOARDS_MIN, BOARDS_PER_RUN - pacedBoards.length))
    boards = [...pacedBoards, ...others]
  }
  const res: DiscoveredFeedResult = {
    boards: boards.length, boardsRead: 0, boardsLive: 0, boardsDead: 0, boardsThrottled: 0, boardsRetry: 0, failedStatuses: {}, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, openJobsEstimate: null,
    created: 0, skippedByScreen: 0, skippedHeldElsewhere: 0, skippedNoName: 0, stoppedAtBudget: false,
  }
  const at = new Date()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const kept: (KeptJob & { system: string })[] = []
  const confirm: { url: string; at: Date }[] = []
  const revive: string[] = []
  const ourLive: string[] = []
  const gone: string[] = []
  let details = 0
  // Two lanes: worker 0 takes the paced systems' boards (then helps with the rest); workers 1-7 never wait on a paced host.
  const takeBoard = boardLanes(boards, paced)
  const cap = Number(process.env.BOARD_OPEN_JOBS_CAP) || BOARD_OPEN_JOBS_CAP_DEFAULT
  res.openJobsEstimate = await openJobsEstimate()
  const maxNew = newRowsAllowed(res.openJobsEstimate, cap)
  await Promise.all(Array.from({ length: 8 }, async (_, worker) => {
    for (let b = takeBoard(worker); b; b = takeBoard(worker)) {
      if (Date.now() - started > BUDGET_MS) { res.stoppedAtBudget = true; return }
      const read = await readBoard(b, started + BUDGET_MS)
      if (read.throttled) { res.boardsThrottled += 1; continue }
      res.boardsRead += 1
      const checked = new Date()
      if (!read.ok) { const k = `${b.system} ${read.status ?? 'none'}`; res.failedStatuses[k] = (res.failedStatuses[k] ?? 0) + 1 }
      if (!read.ok && failedReadVerdict(!!read.transient, b.usJobs, b.failures) === 'retry') {
        // Not answered: keep its status and try again tomorrow; four misses in a row and it stops being read (failures < 4).
        res.boardsRetry += 1
        await prisma.discoveredBoard.update({ where: { id: b.id }, data: { checkedAt: checked, failures: { increment: 1 }, nextReadAt: new Date(checked.getTime() + PASSING_FAILURE_RETRY_MS) } })
        continue
      }
      if (!read.ok) {
        res.boardsDead += 1
        await prisma.discoveredBoard.update({ where: { id: b.id }, data: { status: 'dead', checkedAt: checked, failures: { increment: 1 }, nextReadAt: new Date(checked.getTime() + nextReadDelayMs(null, false)) } })
        continue
      }
      if (!read.employer && read.total > 0) res.skippedNoName += 1
      if (read.jobs.length) res.boardsLive += 1
      res.listed += read.jobs.length
      await prisma.discoveredBoard.update({
        where: { id: b.id },
        data: {
          status: read.jobs.length ? 'live' : 'empty', jobs: read.total, usJobs: read.jobs.length, employer: read.employer, failures: 0,
          checkedAt: checked, nextReadAt: new Date(checked.getTime() + nextReadDelayMs(read.jobs.length, true)),
        },
      })
      if (!read.jobs.length && !read.complete) continue

      // Rows we hold for these jobs, under any of their addresses, and our own rows under the board's address.
      const urls = [...new Set(read.jobs.flatMap((j) => j.urls))]
      const held: { id: string; url: string; archivedAt: Date | null; addedBy: string | null; closeReason: string | null }[] = []
      for (let i = 0; i < urls.length; i += 2000) {
        held.push(...await prisma.exclusiveJobPosting.findMany({ where: { url: { in: urls.slice(i, i + 2000) } }, select: { id: true, url: true, archivedAt: true, addedBy: true, closeReason: true } }))
      }
      const own = read.ownPrefix
        ? await prisma.exclusiveJobPosting.findMany({ where: { url: { gte: read.ownPrefix, lt: read.ownPrefix + '\uffff' }, addedBy: ADDED_BY }, select: { id: true, url: true, archivedAt: true, addedBy: true, closeReason: true }, take: 5000 })
        : []
      const byUrl = new Map<string, typeof held>()
      for (const r of [...held, ...own]) byUrl.set(r.url, [...(byUrl.get(r.url) ?? []), r])
      const listedUrls = new Set(urls)
      const fresh: BoardJob[] = []
      for (const j of read.jobs) {
        const rows = j.urls.flatMap((u) => byUrl.get(u) ?? [])
        if (rows.some((x) => !x.archivedAt || reopenable(x))) continue
        fresh.push(j)
      }
      for (const r of new Map([...held, ...own].map((x) => [x.id, x])).values()) {
        if (listedUrls.has(r.url)) {
          if (!r.archivedAt) confirm.push({ url: r.url, at })
          if (r.archivedAt && reopenable(r)) revive.push(r.id)
          else if (!r.archivedAt && r.addedBy === ADDED_BY) ourLive.push(r.id)
        } else if (r.addedBy === ADDED_BY && !r.archivedAt && read.complete && read.jobs.length) gone.push(r.id)
      }
      if (!read.employer || !fresh.length) continue

      // New jobs: the screen, then the same employer and title held from another source (an aggregator's copy) stays one row.
      const judged: (KeptJob & { system: string })[] = []
      for (const j of fresh) {
        if (kept.length + judged.length >= maxNew) break
        res.candidates += 1
        let v = judge(j.posting, now)
        if (v.keep && j.needsDetail) {
          if (details >= DETAILS_PER_RUN || Date.now() - started > BUDGET_MS) continue
          details += 1
          await jobDetail(b, j)
          v = judge(j.posting, now)
        }
        if (!v.keep) { res.skippedByScreen += 1; continue }
        judged.push({ url: j.url, posting: j.posting, level: v.level, location: v.location, system: b.system })
      }
      if (!judged.length) continue
      const others = await prisma.exclusiveJobPosting.findMany({
        where: { companyName: read.employer, title: { in: [...new Set(judged.map((k) => k.posting.title))] }, archivedAt: null },
        select: { title: true, companyName: true },
        take: 2000,
      })
      const seen = new Set(others.map((o) => dedupeKey(o.companyName, o.title)))
      for (const k of judged) {
        const key = dedupeKey(k.posting.employer, k.posting.title)
        if (seen.has(key)) { res.skippedHeldElsewhere += 1; continue }
        seen.add(key)
        kept.push(k)
      }
    }
  }))

  if (gone.length) {
    const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: new Date(), closeReason: 'removed' } })
    res.archived = g.count
  }
  res.confirmed = await stampVerified(confirm)
  if (revive.length) {
    const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
    res.revived = r.count
  }
  if (ourLive.length) await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive } }, data: { lastConfirmedAt: at, expiresAt } })
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies([...new Set(kept.map((k) => k.posting.employer))])
    for (let i = 0; i < kept.length; i += 500) {
      const r = await prisma.exclusiveJobPosting.createMany({
        skipDuplicates: true,
        data: kept.slice(i, i + 500).map((k) => ({
          ...boardRow(k, { addedBy: ADDED_BY, sourceName: SOURCE_NAME[k.system] ?? k.system, sourceCategory: 'employer' }, now, expiresAt),
          companyId: companyIds.get(k.posting.employer) ?? null,
        })),
      })
      res.created += r.count
    }
  }
  captureServerEvent('system', 'discovered_board_feed_run', { ...res })
  return res
}
