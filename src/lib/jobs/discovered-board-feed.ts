import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, dedupeKey, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { stampVerified } from '@/lib/jobs/liveness-store'
import {
  ashbyJobs, BOARD_OPEN_JOBS_CAP_DEFAULT, FEED_SYSTEMS, greenhouseJobs, leverJobs, nameFromTitle, nextReadDelayMs, smartRecruitersJobs, smartRecruitersText,
  newRowsAllowed, type BoardJob, type BoardSystem,
} from '@/lib/jobs/board-discovery-rules'

// The discovered-board feed (2026-12-20). Board discovery (src/lib/jobs/board-discovery.ts) finds employers' Greenhouse, Lever, Ashby
// and SmartRecruiters boards in Common Crawl's index; this feed reads them through each system's public job API, the boards due first
// (a live board once a day, an empty one weekly, one that did not answer monthly). For each board:
//   - jobs we already hold under any of the job's addresses (the crawler stores the board's page or the employer's own) are confirmed;
//   - new US jobs pass the same import screen and feed rules as every feed, and are added unless we hold the same employer and title
//     from another source, up to DISCOVERED_MAX_NEW_PER_RUN a run;
//   - when the board was read whole, our own rows it no longer lists are archived.
// Database reads per run: up to 500 DiscoveredBoard rows (~150 B), each board's held rows by address (id, url, archivedAt, addedBy,
// ~150 B; a few thousand a run) and a title check for boards with new jobs = about 2-3 MB a run, 24 runs a day = under 0.08 GB a day.

const ADDED_BY = 'discovered_board_feed'
const BUDGET_MS = 235_000
const BOARDS_PER_RUN = 500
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

const SMART_DETAILS_PER_RUN = 1500
const SMART_MAX_PAGES = 20

const SOURCE_NAME: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters' }

export interface DiscoveredFeedResult {
  boards: number
  boardsRead: number
  boardsLive: number
  boardsDead: number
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

async function getJson(url: string): Promise<{ ok: boolean; data: unknown }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
      if (r.ok) return { ok: true, data: await r.json() }
      if (r.status === 404 || r.status === 410 || r.status === 400) return { ok: false, data: null }
    } catch {
      // retried once
    }
  }
  return { ok: false, data: null }
}

async function pageTitleName(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) })
    return r.ok ? nameFromTitle(await r.text()) : null
  } catch {
    return null
  }
}

type Board = { id: string; system: string; key: string; employer: string | null }
type Read = { ok: boolean; complete: boolean; jobs: BoardJob[]; total: number; employer: string | null; ownPrefix: string }

/** One board's US jobs, read through its system's public API. */
async function readBoard(b: Board, deadline: number): Promise<Read> {
  const fail = (ownPrefix: string): Read => ({ ok: false, complete: false, jobs: [], total: 0, employer: b.employer, ownPrefix })
  switch (b.system as BoardSystem) {
    case 'greenhouse': {
      const own = `https://job-boards.greenhouse.io/${b.key}/`
      const r = await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.key}/jobs?content=true`)
      if (!r.ok) return fail(own)
      const d = r.data as { jobs?: { company_name?: string }[] }
      const name = b.employer ?? d.jobs?.find((j) => j.company_name)?.company_name ?? null
      const jobs = name ? greenhouseJobs(b.key, r.data as Parameters<typeof greenhouseJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: d.jobs?.length ?? 0, employer: name, ownPrefix: own }
    }
    case 'lever': {
      const own = `https://jobs.lever.co/${b.key}/`
      const r = await getJson(`https://api.lever.co/v0/postings/${b.key}?mode=json`)
      if (!r.ok || !Array.isArray(r.data)) return fail(own)
      const name = b.employer ?? (r.data.length ? await pageTitleName(`https://jobs.lever.co/${b.key}`) : null)
      const jobs = name ? leverJobs(b.key, r.data as Parameters<typeof leverJobs>[1], name) : []
      return { ok: true, complete: true, jobs, total: r.data.length, employer: name, ownPrefix: own }
    }
    case 'ashby': {
      const own = `https://jobs.ashbyhq.com/${b.key}/`
      const r = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.key)}`)
      if (!r.ok) return fail(own)
      const d = r.data as { jobs?: unknown[] }
      const name = b.employer ?? (d.jobs?.length ? await pageTitleName(`https://jobs.ashbyhq.com/${encodeURIComponent(b.key)}`) : null)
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
        if (!r.ok) return page === 0 ? fail(`https://jobs.smartrecruiters.com/${b.key}/`) : { ok: true, complete: false, jobs, total, employer: b.employer, ownPrefix: `https://jobs.smartrecruiters.com/${b.key}/` }
        const d = r.data as { totalFound?: number; content?: unknown[] }
        total = d.totalFound ?? 0
        jobs.push(...smartRecruitersJobs(d as Parameters<typeof smartRecruitersJobs>[0]))
        if (!d.content?.length || (page + 1) * 100 >= total) { complete = true; break }
      }
      const employer = b.employer ?? jobs[0]?.posting.employer ?? null
      const identifier = /jobs\.smartrecruiters\.com\/([^/]+)\//.exec(jobs[0]?.url ?? '')?.[1] ?? b.key
      return { ok: true, complete, jobs, total, employer, ownPrefix: `https://jobs.smartrecruiters.com/${identifier}/` }
    }
    default:
      return fail('')
  }
}

export async function runDiscoveredBoardFeed(now = new Date(), opts: { boards?: Board[] } = {}): Promise<DiscoveredFeedResult> {
  const started = Date.now()
  const boards = opts.boards ?? await prisma.discoveredBoard.findMany({
    where: { system: { in: [...FEED_SYSTEMS] }, status: { in: ['new', 'live', 'empty', 'dead'] }, failures: { lt: 4 }, nextReadAt: { lte: now } },
    select: { id: true, system: true, key: true, employer: true },
    orderBy: { nextReadAt: 'asc' },
    take: BOARDS_PER_RUN,
  })
  const res: DiscoveredFeedResult = {
    boards: boards.length, boardsRead: 0, boardsLive: 0, boardsDead: 0, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, openJobsEstimate: null,
    created: 0, skippedByScreen: 0, skippedHeldElsewhere: 0, skippedNoName: 0, stoppedAtBudget: false,
  }
  const at = new Date()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const kept: (KeptJob & { system: string })[] = []
  const confirm: { url: string; at: Date }[] = []
  const revive: string[] = []
  const ourLive: string[] = []
  const gone: string[] = []
  let smartDetails = 0
  let next = 0
  const cap = Number(process.env.BOARD_OPEN_JOBS_CAP) || BOARD_OPEN_JOBS_CAP_DEFAULT
  res.openJobsEstimate = await openJobsEstimate()
  const maxNew = newRowsAllowed(res.openJobsEstimate, cap)
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < boards.length) {
      if (Date.now() - started > BUDGET_MS) { res.stoppedAtBudget = true; return }
      const b = boards[next++]
      const read = await readBoard(b, started + BUDGET_MS)
      res.boardsRead += 1
      const checked = new Date()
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
      const held: { id: string; url: string; archivedAt: Date | null; addedBy: string | null }[] = []
      for (let i = 0; i < urls.length; i += 2000) {
        held.push(...await prisma.exclusiveJobPosting.findMany({ where: { url: { in: urls.slice(i, i + 2000) } }, select: { id: true, url: true, archivedAt: true, addedBy: true } }))
      }
      const own = read.ownPrefix
        ? await prisma.exclusiveJobPosting.findMany({ where: { url: { gte: read.ownPrefix, lt: read.ownPrefix + '\uffff' }, addedBy: ADDED_BY }, select: { id: true, url: true, archivedAt: true, addedBy: true }, take: 5000 })
        : []
      const byUrl = new Map<string, typeof held>()
      for (const r of [...held, ...own]) byUrl.set(r.url, [...(byUrl.get(r.url) ?? []), r])
      const listedUrls = new Set(urls)
      const fresh: BoardJob[] = []
      for (const j of read.jobs) {
        const rows = j.urls.flatMap((u) => byUrl.get(u) ?? [])
        if (rows.some((x) => !x.archivedAt || x.addedBy === ADDED_BY)) continue
        fresh.push(j)
      }
      for (const r of new Map([...held, ...own].map((x) => [x.id, x])).values()) {
        if (listedUrls.has(r.url)) {
          if (!r.archivedAt) confirm.push({ url: r.url, at })
          if (r.addedBy === ADDED_BY) (r.archivedAt ? revive : ourLive).push(r.id)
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
          if (smartDetails >= SMART_DETAILS_PER_RUN || Date.now() - started > BUDGET_MS) continue
          smartDetails += 1
          const company = /jobs\.smartrecruiters\.com\/([^/]+)\//.exec(j.url)?.[1] ?? b.key
          const d = await getJson(`https://api.smartrecruiters.com/v1/companies/${company}/postings/${j.id}`)
          j.posting.description = smartRecruitersText(d.data as Parameters<typeof smartRecruitersText>[0])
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
