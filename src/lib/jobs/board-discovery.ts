import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { NATIONAL_WORKDAY_BOARDS } from '@/lib/jobs/workday-national-boards'
import { GOV_WORKDAY_BOARDS } from '@/lib/jobs/gov-workday-boards'
import { nextReadDelayMs, readWorkdayCheck, type WorkdayCheck } from '@/lib/jobs/board-discovery-rules'
import { CC_COLLINFO, harvestCrawl } from '@/lib/jobs/common-crawl-index'

// Employer discovery (owner, 2026-12-20: "Build employer discovery"). Most employers we miss post on job systems we can already read
// (Greenhouse, Lever, Ashby, SmartRecruiters, Workday); we just never knew their boards existed. Common Crawl publishes, each month,
// an index of every page it crawled, sorted by address and free to read. This cron reads the part of each new crawl's index that
// covers those systems' board addresses (a binary search of cluster.idx by byte range, then ~100 index blocks, ~20 MB a crawl, from
// data.commoncrawl.org) and files every board it names as a DiscoveredBoard. The discovered-board feed then reads each board's public
// job API: that read is the check (live, empty or gone) and brings in its US jobs. Workday sites are checked by their own hourly cron
// (workday-site-check, runWorkdaySiteCheck below) with the site's one-job list request, and the live ones are read by the Workday feed.
// Database per discovery run: a few thousand narrow inserts when a new crawl comes out (monthly), 4 runs a day.
// Database per Workday check run: up to 400 rows (id, key, ~100 B each), one narrow update each, plus one bounded companyName read
// (40 rows) per live tenant = under 1 MB a run, 24 runs a day (~20 MB a day).

const BUDGET_MS = 250_000
const CRAWLS_KEPT = 3
const WORKDAY_CHECKS_PER_RUN = 400
const WORKDAY_WORKERS = 2
const WORKDAY_PAUSE_MS = 1_000
const WORKDAY_MAX_REFUSALS = 5
// A tenant whose job site sits behind a bot challenge (Cloudflare's cf-mitigated: challenge, sent with a 429) has chosen not to be
// read by programs: that is not a rate limit, and asking again tomorrow gets the same answer (2026-12-21 probe: 26 of 33 sites, every
// one at 4 s apart from a fresh address). The site is filed as blocked, out of the daily queue, and looked at again a month later.
const WORKDAY_BLOCKED_RECHECK_MS = 30 * 86_400_000

export interface BoardDiscoveryResult {
  crawlsRead: string[]
  blocksRead: number
  mbRead: number
  keysFound: number
  boardsAdded: number
  workdayChecked: number
  workdayLive: number
  workdayRateLimited?: number
  workdayBlocked?: number
  stoppedAtBudget: boolean
  error?: string
}

/** Workday tenants the Workday feeds already read: discovery leaves them to those feeds. */
function knownWorkdayTenants(): Set<string> {
  const hosts = [...NATIONAL_WORKDAY_BOARDS.map((b) => b.host), ...GOV_WORKDAY_BOARDS.map((b) => b.host)]
  return new Set(hosts.map((h) => h.split('.')[0].toLowerCase()))
}

const UNNAMED_PER_RUN = 10

async function checkWorkday(key: string): Promise<WorkdayCheck> {
  const [tenant, wd, site] = key.split('|')
  try {
    const r = await fetch(`https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`, {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': 'en-US' },
      body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' }),
      signal: AbortSignal.timeout(20_000),
    })
    const body = r.ok ? await r.json().catch(() => null) : null
    return readWorkdayCheck(r.status, r.headers.get('cf-mitigated'), body)
  } catch {
    return { ok: false, rateLimited: false, jobs: 0, us: null, firstPath: null }
  }
}

/** A Workday legal-entity name without its internal codes: "100 Panera, LLC" → "Panera, LLC", "Advance Stores Company Inc (500)" →
 * "Advance Stores Company Inc", "Vicar Operating, Inc. dba VCA" → "VCA", "CH10 - BJB Bank Julius Baer & Co. Ltd." → "BJB Bank Julius Baer & Co. Ltd.". */
export function cleanHiringOrg(raw: string | null | undefined): string | null {
  let n = (raw ?? '').replace(/\s+/g, ' ').trim()
  const dba = /\bd\/?b\/?a\.?\s+(.+)$/i.exec(n)
  if (dba) n = dba[1].trim()
  n = n.replace(/^(?:[A-Z]{0,4}_?\d{2,5}|[A-Z]{2,4}\d{0,4}(?=\s+-\s))(?:\s+-)?\s+(?=\S)/, '').replace(/\s*\(\d{1,5}\)\s*$/, '').trim()
  return n || null
}

/** The employer a Workday job names itself (the job page's hiringOrganization), for a tenant we hold no jobs from yet. */
async function workdayHiringOrg(key: string, path: string): Promise<string | null> {
  const [tenant, wd, site] = key.split('|')
  try {
    const r = await fetch(`https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}${path}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    })
    if (!r.ok) return null
    const d = (await r.json()) as { hiringOrganization?: { name?: string } }
    const name = cleanHiringOrg(d.hiringOrganization?.name)
    return name && name.length > 1 ? name : null
  } catch {
    return null
  }
}

/** The employer name our own rows give a Workday tenant (most common, from a bounded sample), or null. */
async function workdayEmployer(tenant: string, wd: string): Promise<string | null> {
  const prefix = `https://${tenant}.${wd}.myworkdayjobs.com/`
  const rows = await prisma.exclusiveJobPosting.findMany({ where: { url: { gte: prefix, lt: prefix + '\uffff' } }, select: { companyName: true }, take: 40 })
  const tally = new Map<string, number>()
  for (const r of rows) if (r.companyName) tally.set(r.companyName, (tally.get(r.companyName) ?? 0) + 1)
  return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/**
 * Files one Workday check: known tenant, live (the first live site of a tenant), duplicate, empty or dead. A bot challenge from
 * this app's address files the site as blocked, for the GitHub relay to check from its own address. `hiringOrg` is the
 * employer the relay read off the site's first job, used when our own rows name none.
 */
async function saveWorkdayCheck(
  b: { id: string; key: string },
  c: WorkdayCheck,
  liveTenants: Set<string>,
  res: { workdayChecked: number; workdayLive: number },
  hiringOrg?: string | null,
): Promise<void> {
  const [tenant, wd] = b.key.split('|')
  const now = new Date()
  res.workdayChecked += 1
  const live = c.ok && c.jobs > 0 && (c.us ?? 1) > 0
  // One live site per tenant is kept (a tenant's other sites list the same jobs or internal ones).
  const dupe = live && liveTenants.has(tenant)
  if (live && !dupe) { liveTenants.add(tenant); res.workdayLive += 1 }
  const employer = live && !dupe
    ? ((await workdayEmployer(tenant, wd)) ?? hiringOrg ?? (c.firstPath && hiringOrg === undefined ? await workdayHiringOrg(b.key, c.firstPath) : null))
    : null
  await prisma.discoveredBoard.update({
    where: { id: b.id },
    data: {
      status: dupe ? 'duplicate' : live ? 'live' : c.ok ? 'empty' : 'dead',
      jobs: c.jobs,
      usJobs: c.us,
      employer,
      checkedAt: now,
      failures: c.ok ? 0 : { increment: 1 },
      nextReadAt: new Date(now.getTime() + nextReadDelayMs(c.us ?? c.jobs, c.ok)),
    },
  })
}

async function checkWorkdayBoards(started: number, res: BoardDiscoveryResult): Promise<void> {
  // New sites only: a blocked one is the GitHub relay's (workdayRelayDue), which reads from an address Workday's challenge lets through.
  const boards = await prisma.discoveredBoard.findMany({
    where: { system: 'workday', status: 'new', nextReadAt: { lte: new Date() } },
    select: { id: true, key: true },
    orderBy: { nextReadAt: 'asc' },
    take: WORKDAY_CHECKS_PER_RUN,
  })
  const known = knownWorkdayTenants()
  const liveTenants = new Set<string>()
  let next = 0
  let limited = false
  // Two at a time with a pause: eight at once drew 429s from Workday for most sites (2026-12-20, 1,265 marked dead that were not).
  await Promise.all(Array.from({ length: WORKDAY_WORKERS }, async () => {
    while (next < boards.length && !limited) {
      if (Date.now() - started > BUDGET_MS) { res.stoppedAtBudget = true; return }
      const b = boards[next++]
      const [tenant] = b.key.split('|')
      const now = new Date()
      if (known.has(tenant)) {
        await prisma.discoveredBoard.update({ where: { id: b.id }, data: { status: 'known', checkedAt: now, nextReadAt: new Date(now.getTime() + 365 * 86_400_000) } })
        continue
      }
      const c = await checkWorkday(b.key)
      if (c.blocked) {
        res.workdayBlocked = (res.workdayBlocked ?? 0) + 1
        await prisma.discoveredBoard.update({ where: { id: b.id }, data: { status: 'blocked', checkedAt: now, nextReadAt: new Date(now.getTime() + WORKDAY_BLOCKED_RECHECK_MS) } })
        await new Promise((r) => setTimeout(r, WORKDAY_PAUSE_MS))
        continue
      }
      if (c.rateLimited) {
        // Workday refuses some sites at a time, not every site (the national Workday feed reads most of its sites in the same hours):
        // this one stays new and waits a day, and the run goes on to others, stopping after a few refusals.
        res.workdayRateLimited = (res.workdayRateLimited ?? 0) + 1
        await prisma.discoveredBoard.update({ where: { id: b.id }, data: { nextReadAt: new Date(now.getTime() + 86_400_000) } })
        if (res.workdayRateLimited >= WORKDAY_MAX_REFUSALS) limited = true
        await new Promise((r) => setTimeout(r, WORKDAY_PAUSE_MS * 3))
        continue
      }
      await saveWorkdayCheck(b, c, liveTenants, res)
      await new Promise((r) => setTimeout(r, WORKDAY_PAUSE_MS))
    }
  }))
}

// The GitHub relay (owner, 2026-12-29). Workday's Cloudflare challenges Vercel's addresses on most sites (2026-12-29 probe of 20
// blocked sites: 15 challenged from a Vercel sandbox, 7 from a GitHub runner, and a different 7 on a second pass), so a challenge
// from here says nothing about the site. A scheduled GitHub job (.github/workflows/workday-relay.yml) asks for the blocked sites
// due, makes the same one-job list request from its own address, and posts the answers back. A site challenged there too stays
// blocked and is asked again the next day: the challenge falls on requests, not on sites.
// Database per relay run: one read of up to 150 rows (300 at most) (id, key, ~100 B), one narrow update each, plus one bounded companyName read
// (40 rows) per newly live tenant = under 1 MB a run, 12 runs a day.

export const WORKDAY_RELAY_BATCH = 300
const WORKDAY_RELAY_RETRY_MS = 20 * 3_600_000

/** The blocked Workday sites the relay should check now: not checked in the last 20 hours, longest-waiting first. */
export async function workdayRelayDue(limit = WORKDAY_RELAY_BATCH): Promise<{ id: string; key: string }[]> {
  return prisma.discoveredBoard.findMany({
    where: { system: 'workday', status: 'blocked', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(Date.now() - WORKDAY_RELAY_RETRY_MS) } }] },
    select: { id: true, key: true },
    orderBy: { checkedAt: 'asc' },
    take: Math.min(limit, WORKDAY_RELAY_BATCH),
  })
}

export interface WorkdayRelayAnswer {
  id: string
  /** HTTP status of the one-job list request, 0 when it did not answer. */
  status: number
  cfMitigated: string | null
  body: unknown
  /** The hiringOrganization of the site's first job, when the relay read it. */
  hiringOrg?: string | null
}

export interface WorkdayRelayResult { answers: number; checked: number; live: number; stillChallenged: number; rateLimited: number; unknown: number }

/** Files the relay's answers. Only blocked Workday rows are touched; an id that is not one is ignored. */
export async function saveWorkdayRelay(answers: WorkdayRelayAnswer[]): Promise<WorkdayRelayResult> {
  const out: WorkdayRelayResult = { answers: answers.length, checked: 0, live: 0, stillChallenged: 0, rateLimited: 0, unknown: 0 }
  const rows = await prisma.discoveredBoard.findMany({
    where: { id: { in: answers.slice(0, WORKDAY_RELAY_BATCH).map((a) => a.id) }, system: 'workday', status: 'blocked' },
    select: { id: true, key: true },
  })
  const byId = new Map(rows.map((r) => [r.id, r]))
  const known = knownWorkdayTenants()
  // A tenant that already has a live site keeps that one.
  const tenants = [...new Set(rows.map((r) => r.key.split('|')[0]))]
  const liveTenants = new Set<string>()
  if (tenants.length) {
    const liveRows = await prisma.discoveredBoard.findMany({
      where: { system: 'workday', status: 'live', OR: tenants.map((t) => ({ key: { startsWith: `${t}|` } })) },
      select: { key: true },
      take: 1000,
    })
    for (const r of liveRows) liveTenants.add(r.key.split('|')[0])
  }
  const res = { workdayChecked: 0, workdayLive: 0 }
  for (const a of answers.slice(0, WORKDAY_RELAY_BATCH)) {
    const b = byId.get(a.id)
    if (!b) { out.unknown += 1; continue }
    const now = new Date()
    if (known.has(b.key.split('|')[0])) {
      await prisma.discoveredBoard.update({ where: { id: b.id }, data: { status: 'known', checkedAt: now, nextReadAt: new Date(now.getTime() + 365 * 86_400_000) } })
      continue
    }
    const c = readWorkdayCheck(a.status, a.cfMitigated, a.body)
    if (c.blocked || c.rateLimited || a.status === 0) {
      // Asked again tomorrow (workdayRelayDue goes by checkedAt).
      if (c.blocked) out.stillChallenged += 1
      else out.rateLimited += 1
      await prisma.discoveredBoard.update({ where: { id: b.id }, data: { checkedAt: now } })
      continue
    }
    // Workday sometimes puts a company code in front of the name ("0045 Tyson Fresh Meats, Inc.").
    const org = typeof a.hiringOrg === 'string' ? a.hiringOrg.replace(/^\d+\s+/, '').trim() : ''
    await saveWorkdayCheck(b, c, liveTenants, res, org.length > 1 ? org : null)
  }
  out.checked = res.workdayChecked
  out.live = res.workdayLive
  captureServerEvent('system', 'workday_relay_run', { ...out })
  return out
}

export async function runBoardDiscovery(now = new Date()): Promise<BoardDiscoveryResult> {
  const started = Date.now()
  const res: BoardDiscoveryResult = { crawlsRead: [], blocksRead: 0, mbRead: 0, keysFound: 0, boardsAdded: 0, workdayChecked: 0, workdayLive: 0, stoppedAtBudget: false }
  try {
    const info = (await (await fetch(CC_COLLINFO, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) })).json()) as { id: string }[]
    const recent = info.map((c) => c.id).filter((id) => /^CC-MAIN-\d{4}-\d{2}$/.test(id)).slice(0, CRAWLS_KEPT)
    const done = new Set((await prisma.boardDiscoveryCrawl.findMany({ where: { crawl: { in: recent } }, select: { crawl: true } })).map((c) => c.crawl))
    for (const crawl of recent.filter((c) => !done.has(c))) {
      if (Date.now() - started > BUDGET_MS / 2) { res.stoppedAtBudget = true; break }
      const found = await harvestCrawl(crawl, res)
      res.keysFound += found.size
      const rows = [...found.entries()].map(([id, v]) => ({ id, system: v.system, key: v.key, foundIn: crawl, nextReadAt: now }))
      for (let i = 0; i < rows.length; i += 1000) {
        const r = await prisma.discoveredBoard.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true })
        res.boardsAdded += r.count
      }
      await prisma.boardDiscoveryCrawl.create({ data: { crawl, boards: found.size } })
      res.crawlsRead.push(crawl)
    }
  } catch (e) {
    res.error = e instanceof Error ? e.message : String(e)
  }
  res.mbRead = Math.round(res.mbRead * 10) / 10
  captureServerEvent('system', 'board_discovery_run', { ...res, crawlsRead: res.crawlsRead.length })
  return res
}

export type WorkdaySiteCheckResult = Pick<BoardDiscoveryResult, 'workdayChecked' | 'workdayLive' | 'workdayRateLimited' | 'workdayBlocked' | 'stoppedAtBudget'> & { queueLeft: number }

/** Hourly: checks discovered Workday sites that are due (new ones, and blocked ones a month on), up to 400 a run. */
export async function runWorkdaySiteCheck(): Promise<WorkdaySiteCheckResult> {
  const res: BoardDiscoveryResult = { crawlsRead: [], blocksRead: 0, mbRead: 0, keysFound: 0, boardsAdded: 0, workdayChecked: 0, workdayLive: 0, stoppedAtBudget: false }
  await checkWorkdayBoards(Date.now(), res)
  const queueLeft = await prisma.discoveredBoard.count({ where: { system: 'workday', status: 'new' } })
  const out = { workdayChecked: res.workdayChecked, workdayLive: res.workdayLive, workdayRateLimited: res.workdayRateLimited, workdayBlocked: res.workdayBlocked, stoppedAtBudget: res.stoppedAtBudget, queueLeft }
  captureServerEvent('system', 'workday_site_check_run', out)
  return out
}

/**
 * Discovered Workday sites, read by the national Workday feed's own code: the live sites with an employer name that are due, oldest
 * first, at most `limit` a run, each then due again a day later.
 */
export async function runDiscoveredWorkday(now = new Date(), limit = 50) {
  // A live site whose name was not found when it was filed (the job page was challenged, and we held none of its jobs) was never read:
  // 64 on 2026-12-31, Advance Auto Parts' 16,148 US jobs among them. Up to UNNAMED_PER_RUN a run are named from our rows or their first
  // job's hiringOrganization, and read once named.
  const unnamed = await prisma.discoveredBoard.findMany({
    where: { system: 'workday', status: 'live', employer: null }, select: { id: true, key: true }, orderBy: { checkedAt: 'asc' }, take: UNNAMED_PER_RUN,
  })
  let named = 0
  for (const u of unnamed) {
    const [tenant, wd] = u.key.split('|')
    let name = await workdayEmployer(tenant, wd)
    if (!name) { const c = await checkWorkday(u.key); name = c.ok && c.firstPath ? await workdayHiringOrg(u.key, c.firstPath) : null }
    await prisma.discoveredBoard.update({ where: { id: u.id }, data: name ? { employer: name, nextReadAt: now } : { checkedAt: new Date() } })
    if (name) named += 1
  }
  const due = await prisma.discoveredBoard.findMany({
    where: { system: 'workday', status: 'live', employer: { not: null }, nextReadAt: { lte: now } },
    select: { id: true, key: true, employer: true },
    orderBy: { nextReadAt: 'asc' },
    take: limit,
  })
  const { runWorkdayNationalFeed } = await import('@/lib/jobs/workday-national-feed')
  const boards = due.map((d) => { const [tenant, wd, site] = d.key.split('|'); return { host: `${tenant}.${wd}`, site, employer: d.employer! } })
  const result = boards.length ? await runWorkdayNationalFeed(now, { boards }) : null
  if (due.length) {
    await prisma.discoveredBoard.updateMany({ where: { id: { in: due.map((d) => d.id) } }, data: { checkedAt: new Date(), nextReadAt: new Date(now.getTime() + 86_400_000) } })
  }
  return { sites: boards.length, named, result }
}
