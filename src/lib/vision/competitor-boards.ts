import 'server-only'
import { prisma } from '@/lib/prisma'
import { fetchText } from '@/lib/jobs/gov-feed-core'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { captureServerEvent } from '@/lib/posthog/server'
import { fileCompetitorBoardToCrm } from './competitor-board-crm'
import { fetchPage, robotsAllowed } from './polite-fetch'
import { paylocityGuidFromPage, paylocityJobUrl } from '@/lib/jobs/employer-site-core'
import {
  boardComparison, boardGap, boardRoot, inScopeCount, parentNameCandidates, squashedOrgName, careerSystemFromPage, cavunoJobPage, getroJobPage, getroJobTotal, getroSitemapEmployers, identifyJobSystem, isAggregatorLink,
  jboardJobPage, jboardJobUrls,
  jobSitemapsFromIndex, nameFromSlug, slugify, type BoardEmployerListing, type BoardPlatform,
} from './competitor-boards-core'

// Competitor job boards, read weekly (competitor-boards cron, in bundle-wednesday):
//  1. Each board's size: open jobs and employers, from its public pages and sitemaps (2-3 requests a board; one per job sitemap
//     on JBoard), kept as a count row
//     so the page shows growth.
//  2. Each employer's own job system, from the original link of one of its jobs on the board (1 request an employer, again
//     only every 30 days). The competitor-board employer feed then reads those systems directly.
// Requests are identified (NextChapter Research user agent) and spaced a second apart per board (Getro's robots.txt asks for a
// one-second crawl delay, and so does JBoard's). Database: the board rows (tens), their employers (hundreds, ~300 B each) and one count row a board.

const PAGE_TIMEOUT_MS = 20_000
const CRAWL_DELAY_MS = 1_000
const RECHECK_EMPLOYER_MS = 30 * 86_400_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Child sitemaps read in one run (each lists up to ~3,000 jobs). A board past this is counted as at least this many. */
const MAX_JBOARD_SITEMAPS = 60

/** employers: from the sitemap (Getro, Cavuno). JBoard sitemaps do not name employers: jobUrls are sampled for them instead. */
interface BoardRead { jobCount: number; employers: BoardEmployerListing[]; jobUrls?: string[] }

/** The board's size and employers, or a reason it could not be read. */
async function readBoard(platform: BoardPlatform, root: string): Promise<BoardRead | { error: string }> {
  if (platform === 'GETRO') {
    const jobsHtml = await fetchText(`${root}/jobs`, PAGE_TIMEOUT_MS)
    const jobCount = jobsHtml ? getroJobTotal(jobsHtml) : null
    await sleep(CRAWL_DELAY_MS)
    let xml = await fetchText(`${root}/sitemap.xml`, PAGE_TIMEOUT_MS)
    if (jobCount == null) return { error: jobsHtml ? 'The board page did not carry a job count' : 'The board did not load' }
    // Boards on a getro.com address publish no sitemap: their size is still read, their employers are not.
    if (!xml) return { jobCount, employers: [] }
    if (xml.includes('<sitemapindex')) {
      const parts: string[] = []
      for (const child of jobSitemapsFromIndex('GETRO', xml).slice(0, MAX_JBOARD_SITEMAPS)) {
        await sleep(CRAWL_DELAY_MS)
        const part = await fetchText(child, PAGE_TIMEOUT_MS)
        if (!part) return { error: `A sitemap did not load (${child})` }
        parts.push(part)
      }
      xml = parts.join('\n')
    }
    return { jobCount, employers: getroSitemapEmployers(xml, root) }
  }
  const index = await fetchText(`${root}/sitemap.xml`, PAGE_TIMEOUT_MS)
  if (!index) return { error: 'The board\'s sitemap did not load' }
  const children = jobSitemapsFromIndex(platform, index).slice(0, MAX_JBOARD_SITEMAPS)
  if (children.length === 0) return { error: `The sitemap lists no job pages (is this a ${platform === 'CAVUNO' ? 'Cavuno' : 'JBoard'} board?)` }
  const employers = new Map<string, BoardEmployerListing>()
  const jobUrls: string[] = []
  for (const child of children) {
    await sleep(CRAWL_DELAY_MS)
    const xml = await fetchText(child, PAGE_TIMEOUT_MS)
    if (!xml) return { error: `A job sitemap did not load (${child})` }
    if (platform === 'CAVUNO') {
      for (const e of getroSitemapEmployers(xml, root)) {
        const had = employers.get(e.slug)
        if (had) had.jobUrls.push(...e.jobUrls)
        else employers.set(e.slug, e)
      }
    } else {
      jobUrls.push(...jboardJobUrls(xml, root))
    }
  }
  if (platform === 'CAVUNO') {
    const list = [...employers.values()]
    return { jobCount: list.reduce((n, e) => n + e.jobUrls.length, 0), employers: list }
  }
  return { jobCount: jobUrls.length, employers: [], jobUrls }
}

/**
 * The board's jobs in our scope: the share of the job addresses in its sitemaps that are in scope, applied to its job count (a
 * Getro board's count comes from its job page and can be larger than its sitemaps). Null when the sitemaps list no jobs.
 */
function boardInScope(jobCount: number, jobUrls: string[]): number | null {
  if (jobUrls.length === 0) return null
  return Math.round((jobCount * inScopeCount(jobUrls)) / jobUrls.length)
}

/** The original link and employer name of one job page on the board. */
async function readJobPage(platform: BoardPlatform, url: string) {
  const html = await fetchText(url, PAGE_TIMEOUT_MS)
  if (!html) return null
  return platform === 'GETRO' ? getroJobPage(html) : platform === 'CAVUNO' ? cavunoJobPage(html) : jboardJobPage(html)
}

/**
 * JBoard: employers come from a sample of job pages (its sitemaps name only jobs). Each run reads up to `limit` jobs at random,
 * so the employer list fills in over the weeks; an employer's jobCount is how many of the sampled jobs were its.
 */
async function sampleJboardEmployers(boardId: string, boardUrl: string, jobUrls: string[], limit: number, deadline: number): Promise<number> {
  const picked = [...jobUrls].sort(() => Math.random() - 0.5).slice(0, limit)
  const seen = new Map<string, { name: string; jobs: number; inScope: number; url: string; applyUrl: string | null }>()
  for (const url of picked) {
    if (Date.now() > deadline) break
    await sleep(CRAWL_DELAY_MS)
    const page = await readJobPage('JBOARD', url)
    if (!page?.employer) continue
    const slug = slugify(page.employer)
    const e = seen.get(slug) ?? { name: page.employer, jobs: 0, inScope: 0, url, applyUrl: page.applyUrl }
    e.jobs++
    e.inScope += inScopeCount([url])
    seen.set(slug, e)
  }
  const now = new Date()
  for (const [slug, e] of seen) {
    const sys = identifyJobSystem(e.applyUrl, [new URL(boardUrl).hostname])
    const companyId = await matchCompany(e.name)
    const data = {
      name: e.name, jobCount: e.jobs, inScopeJobCount: e.inScope, sampleJobUrl: e.url, applyUrl: e.applyUrl, system: sys?.system ?? 'none',
      systemKey: sys?.key ?? null, companyId, checkedAt: now, lastSeenAt: now,
    }
    await prisma.competitorBoardEmployer.upsert({ where: { boardId_slug: { boardId, slug } }, create: { boardId, slug, ...data }, update: data })
  }
  return seen.size
}

export interface BoardRefreshResult { boardId: string; url: string; ok: boolean; jobCount?: number; employers?: number; identified: number; error?: string }

/** Reads one board (part 1) and identifies up to `identifyLimit` of its employers' job systems (part 2). Never throws. */
export async function refreshCompetitorBoard(boardId: string, opts: { identifyLimit?: number; deadline?: number } = {}): Promise<BoardRefreshResult> {
  const board = await prisma.competitorJobBoard.findUnique({ where: { id: boardId }, select: { id: true, url: true, platform: true, competitorId: true } })
  if (!board) return { boardId, url: '', ok: false, identified: 0, error: 'No such board' }
  const platform = board.platform as BoardPlatform
  const now = new Date()
  const res: BoardRefreshResult = { boardId, url: board.url, ok: false, identified: 0 }
  try {
    const read = await readBoard(platform, board.url)
    if ('error' in read) {
      await prisma.competitorJobBoard.update({ where: { id: board.id }, data: { status: 'UNREADABLE', checkError: read.error, checkedAt: now } })
      return { ...res, error: read.error }
    }
    if (platform === 'JBOARD') {
      const identified = await sampleJboardEmployers(board.id, board.url, read.jobUrls ?? [], opts.identifyLimit ?? 40, opts.deadline ?? Date.now() + 120_000)
      // Employers seen in a sample in the last 90 days.
      const employerCount = await prisma.competitorBoardEmployer.count({ where: { boardId: board.id, lastSeenAt: { gt: new Date(now.getTime() - 90 * 86_400_000) } } })
      await prisma.$transaction([
        prisma.competitorJobBoard.update({
          where: { id: board.id },
          data: { status: 'ACTIVE', checkError: null, checkedAt: now, jobCount: read.jobCount, employerCount, inScopeJobCount: boardInScope(read.jobCount, read.jobUrls ?? []) },
        }),
        prisma.competitorJobBoardCount.create({ data: { boardId: board.id, checkedAt: now, jobCount: read.jobCount, employerCount } }),
      ])
      captureServerEvent('cron', 'competitor_board_read', { boardId: board.id, competitorId: board.competitorId, platform, jobCount: read.jobCount, employers: employerCount, identified })
      return { ...res, ok: true, jobCount: read.jobCount, employers: employerCount, identified }
    }
    const withJobs = read.employers.filter((e) => e.jobUrls.length > 0)
    const inScopeJobCount = boardInScope(read.jobCount, read.employers.flatMap((e) => e.jobUrls))
    await prisma.$transaction([
      prisma.competitorJobBoard.update({
        where: { id: board.id },
        data: { status: 'ACTIVE', checkError: null, checkedAt: now, jobCount: read.jobCount, employerCount: read.employers.length, inScopeJobCount },
      }),
      prisma.competitorJobBoardCount.create({ data: { boardId: board.id, checkedAt: now, jobCount: read.jobCount, employerCount: read.employers.length } }),
    ])
    // Employers: upsert each listing (name stays as the job page gave it once known); one not listed any more drops to 0 jobs.
    const known = await prisma.competitorBoardEmployer.findMany({ where: { boardId: board.id }, select: { slug: true } })
    const knownSlugs = new Set(known.map((k) => k.slug))
    for (const e of read.employers) {
      const data = { jobCount: e.jobUrls.length, inScopeJobCount: inScopeCount(e.jobUrls), sampleJobUrl: e.jobUrls[0] ?? null, lastSeenAt: now }
      if (knownSlugs.has(e.slug)) {
        await prisma.competitorBoardEmployer.update({ where: { boardId_slug: { boardId: board.id, slug: e.slug } }, data })
      } else {
        await prisma.competitorBoardEmployer.create({ data: { boardId: board.id, slug: e.slug, name: e.name ?? nameFromSlug(e.slug), ...data } })
      }
    }
    const listed = new Set(read.employers.map((e) => e.slug))
    const dropped = [...knownSlugs].filter((s) => !listed.has(s))
    if (dropped.length) await prisma.competitorBoardEmployer.updateMany({ where: { boardId: board.id, slug: { in: dropped } }, data: { jobCount: 0 } })
    res.ok = true
    res.jobCount = read.jobCount
    res.employers = read.employers.length
    res.identified = await identifyEmployers(board.id, board.url, platform, opts.identifyLimit ?? 40, opts.deadline ?? Date.now() + 120_000)
    captureServerEvent('cron', 'competitor_board_read', {
      boardId: board.id, competitorId: board.competitorId, platform, jobCount: read.jobCount, employers: read.employers.length,
      employersWithJobs: withJobs.length, identified: res.identified,
    })
    return res
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    console.error('competitor board read failed', board.url, e)
    return { ...res, error }
  }
}

/**
 * Employers traced before the domain was kept (2026-12-17) to an aggregator or social link ('other') or to nothing ('none') are
 * traced once more, so the career-site lookup below gets its chance on them without waiting 30 days.
 */
const DOMAIN_KEPT_FROM = new Date('2026-12-18T00:00:00Z')

/**
 * The employer's own career site, when the board's link went to an aggregator (LinkedIn, Indeed, a Google form) or to nothing:
 * careers.<domain>, jobs.<domain>, then <domain>/careers, each only if robots.txt allows. The page it lands on names the system
 * (careerSystemFromPage). At most three requests an employer. Career sites, not the corporate site, are where the jobs are.
 */
async function careerSiteSystem(domain: string) {
  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return null
  for (const url of [`https://careers.${d}/`, `https://jobs.${d}/`, `https://www.${d}/careers`]) {
    if (!(await robotsAllowed(url))) continue
    const page = await fetchPage(url)
    if (!page) continue
    const sys = careerSystemFromPage(page.url, page.html, d)
    if (sys) return { ...sys, url: page.url }
    await sleep(CRAWL_DELAY_MS)
  }
  return null
}

/**
 * A system the link alone cannot key: a Paylocity link to one job ('job:<id>') is read once for the employer's company guid
 * (the job page links to its list page). Anything else is returned as it is.
 */
async function keyedSystem(sys: { system: string; key: string } | null): Promise<{ system: string; key: string } | null> {
  if (sys?.system !== 'paylocity' || !sys.key.startsWith('job:')) return sys
  const url = paylocityJobUrl(sys.key.slice(4))
  const page = (await robotsAllowed(url)) ? await fetchPage(url) : null
  const guid = page ? paylocityGuidFromPage(page.html) : null
  return guid ? { system: 'paylocity', key: guid } : { system: 'other', key: 'recruiting.paylocity.com' }
}

/**
 * Employers traced to 'other' before a reader for their system existed (ADP Workforce Now and BambooHR on 2026-12-17,
 * Paylocity on 2026-12-18) are re-keyed from the link already stored, without waiting 30 days for a re-trace. Only Paylocity
 * job links cost a request. Database: the 'other' rows with a link (about 1,000, ~250 B each), and an update for each change.
 */
export async function reclassifyTracedEmployers(deadline: number): Promise<number> {
  const rows = await prisma.competitorBoardEmployer.findMany({
    where: { system: 'other', applyUrl: { not: null }, jobCount: { gt: 0 } },
    select: { id: true, applyUrl: true, board: { select: { url: true } } },
    take: 5_000,
  })
  let changed = 0
  for (const r of rows) {
    if (Date.now() > deadline) break
    let sys: { system: string; key: string } | null = identifyJobSystem(r.applyUrl, [new URL(r.board.url).hostname])
    if (!sys || sys.system === 'other' || sys.system === 'careersite') continue
    if (sys.system === 'paylocity' && sys.key.startsWith('job:')) { await sleep(CRAWL_DELAY_MS); sys = await keyedSystem(sys) }
    if (!sys || sys.system === 'other') continue
    await prisma.competitorBoardEmployer.update({ where: { id: r.id }, data: { system: sys.system, systemKey: sys.key } })
    changed++
  }
  return changed
}

/**
 * Our company for a board's employer name: the exact normalized name; else the same name with spaces removed ("CVSHealth" is
 * CVS Health; the squashed-name index on Company, and only when one company has it); else a parent name when the board names a
 * site or country of the employer (parentNameCandidates). At most three indexed lookups.
 */
export async function matchCompany(name: string): Promise<string | null> {
  const exact = await prisma.company.findUnique({ where: { canonicalNameNormalized: normalizeOrgName(name) }, select: { id: true } })
  if (exact) return exact.id
  const squashed = squashedOrgName(name)
  if (squashed.length >= 5) {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Company" WHERE replace("canonicalNameNormalized", ' ', '') = ${squashed} LIMIT 2`
    if (rows.length === 1) return rows[0].id
  }
  const candidates = parentNameCandidates(name)
  if (candidates.length === 0) return null
  const found = await prisma.company.findMany({ where: { canonicalNameNormalized: { in: candidates } }, select: { id: true, canonicalNameNormalized: true } })
  for (const c of candidates) {
    const hit = found.find((f) => f.canonicalNameNormalized === c)
    if (hit) return hit.id
  }
  return null
}

/**
 * Board employers not matched to a company, biggest first, tried again with matchCompany (daily, in the trace cron, within its
 * own time limit). Database: up to 2,000 narrow rows (~80 B) and three indexed lookups each.
 */
export async function rematchBoardEmployers(deadline: number): Promise<number> {
  const rows = await prisma.competitorBoardEmployer.findMany({
    where: { companyId: null, jobCount: { gt: 0 } }, select: { id: true, name: true }, orderBy: { jobCount: 'desc' }, take: 2_000,
  })
  const byName = new Map<string, string | null>()
  let matched = 0
  for (const r of rows) {
    if (Date.now() > deadline) break
    if (!byName.has(r.name)) byName.set(r.name, await matchCompany(r.name))
    const companyId = byName.get(r.name)
    if (!companyId) continue
    await prisma.competitorBoardEmployer.update({ where: { id: r.id }, data: { companyId } })
    matched++
  }
  return matched
}

/** Part 2: for employers with jobs whose system is unknown or 30 days old, read one job page and record its original system. */
async function identifyEmployers(boardId: string, boardUrl: string, platform: BoardPlatform, limit: number, deadline: number): Promise<number> {
  if (limit <= 0) return 0
  const stale = new Date(Date.now() - RECHECK_EMPLOYER_MS)
  const todo = await prisma.competitorBoardEmployer.findMany({
    where: {
      boardId, jobCount: { gt: 0 }, sampleJobUrl: { not: null },
      OR: [
        { checkedAt: null }, { checkedAt: { lt: stale } },
        { system: { in: ['other', 'none'] }, domain: null, checkedAt: { lt: DOMAIN_KEPT_FROM } },
      ],
    },
    select: { id: true, name: true, sampleJobUrl: true },
    orderBy: { jobCount: 'desc' },
    take: limit,
  })
  const boardHost = new URL(boardUrl).hostname
  let done = 0
  for (const e of todo) {
    if (Date.now() > deadline) break
    await sleep(CRAWL_DELAY_MS)
    const page = await readJobPage(platform, e.sampleJobUrl!)
    const name = page?.employer?.trim() || e.name
    let sys: { system: string; key: string } | null = identifyJobSystem(page?.applyUrl, [boardHost])
    if (page?.domain && (isAggregatorLink(page.applyUrl, [boardHost]) || !sys || sys.system === 'other')) {
      const own = await careerSiteSystem(page.domain).catch(() => null)
      if (own) sys = { system: own.system, key: own.key }
    }
    sys = await keyedSystem(sys).catch(() => sys)
    const companyId = await matchCompany(name)
    await prisma.competitorBoardEmployer.update({
      where: { id: e.id },
      data: {
        name, applyUrl: page?.applyUrl ?? null, domain: page?.domain ?? null, system: sys?.system ?? (page ? 'none' : null), systemKey: sys?.key ?? null,
        companyId, checkedAt: new Date(),
      },
    })
    done++
  }
  return done
}

export interface CompetitorBoardTraceResult { boards: number; traced: number; untracedJobsBefore: number; reclassified: number; rematched: number }

/**
 * The daily trace (competitor-board-trace cron, in bundle-late-morning): the weekly run reaches only ~500 of ~10,000 employers,
 * so every day the boards with the most untraced jobs are worked, six at a time (each a different host, one request a second
 * each), biggest employers first, until the budget is spent. Database: one grouped read of the untraced employers (~100 board
 * rows), then per employer one ~300 B read and one update.
 */
export async function traceCompetitorBoardEmployers(budgetMs = 600_000): Promise<CompetitorBoardTraceResult> {
  const deadline = Date.now() + budgetMs
  const reclassified = await reclassifyTracedEmployers(Date.now() + Math.min(120_000, budgetMs / 4)).catch((e: unknown) => { console.error('competitor board reclassify failed', e); return 0 })
  const rematched = await rematchBoardEmployers(Date.now() + Math.min(60_000, budgetMs / 8)).catch((e: unknown) => { console.error('competitor board rematch failed', e); return 0 })
  const stale = new Date(Date.now() - RECHECK_EMPLOYER_MS)
  const due = await prisma.competitorBoardEmployer.groupBy({
    by: ['boardId'],
    where: {
      jobCount: { gt: 0 }, sampleJobUrl: { not: null },
      OR: [
        { checkedAt: null }, { checkedAt: { lt: stale } },
        { system: { in: ['other', 'none'] }, domain: null, checkedAt: { lt: DOMAIN_KEPT_FROM } },
      ],
    },
    _sum: { jobCount: true },
  })
  due.sort((a, b) => (b._sum.jobCount ?? 0) - (a._sum.jobCount ?? 0))
  const boards = await prisma.competitorJobBoard.findMany({ where: { id: { in: due.map((d) => d.boardId) } }, select: { id: true, url: true, platform: true } })
  const byId = new Map(boards.map((b) => [b.id, b]))
  let next = 0
  let traced = 0
  const worker = async () => {
    while (next < due.length && Date.now() < deadline - 10_000) {
      const b = byId.get(due[next++].boardId)
      if (!b) continue
      traced += await identifyEmployers(b.id, b.url, b.platform as BoardPlatform, 2_000, deadline).catch((e: unknown) => { console.error('competitor board trace failed', b.url, e); return 0 })
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return { boards: due.length, traced, untracedJobsBefore: due.reduce((n, d) => n + (d._sum.jobCount ?? 0), 0), reclassified, rematched }
}

export interface CompetitorBoardsRunResult { boards: number; read: number; failed: number; identified: number; filedToCrm: number; results: BoardRefreshResult[] }

/**
 * The weekly run. Pass 1 reads every board's size, four at a time (each a different host); JBoard boards sample 10 jobs for
 * employers as they go. Pass 2 traces Getro and Cavuno employers to their own job systems, 15 a board per round, until the time
 * budget is spent; boards read longest ago go first, so a run that stops early picks up there next week.
 */
export async function refreshAllCompetitorBoards(budgetMs = 200_000): Promise<CompetitorBoardsRunResult> {
  const deadline = Date.now() + budgetMs
  const boards = await prisma.competitorJobBoard.findMany({ select: { id: true, platform: true }, orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } } })
  const results: BoardRefreshResult[] = []
  let next = 0
  const worker = async () => {
    while (next < boards.length && Date.now() < deadline - 15_000) {
      const b = boards[next++]
      results.push(await refreshCompetitorBoard(b.id, { identifyLimit: b.platform === 'JBOARD' ? 10 : 0, deadline }))
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  // Their board next to our jobs, so the CRM next step and the boards page carry the comparison.
  await compareBoardsWithOurJobs().catch((e: unknown) => console.error('competitor board comparison failed', e))
  // Each organization running a board is (re)filed in the CRM with the fresh counts. One failing does not stop the rest.
  let filed = 0
  for (const r of results) {
    if (!r.ok) continue
    const f = await fileCompetitorBoardToCrm(r.boardId).catch((e: unknown) => { console.error('competitor board CRM filing failed', r.url, e); return null })
    if (f?.filed) filed++
  }
  const traceable = results.filter((r) => r.ok && boards.find((b) => b.id === r.boardId)?.platform !== 'JBOARD')
  let i = 0
  const tracer = async () => {
    while (i < traceable.length && Date.now() < deadline - 5_000) {
      const r = traceable[i++]
      const platform = boards.find((b) => b.id === r.boardId)!.platform as BoardPlatform
      r.identified += await identifyEmployers(r.boardId, r.url, platform, 15, deadline)
    }
  }
  await Promise.all(Array.from({ length: 4 }, tracer))
  return {
    boards: boards.length,
    read: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    identified: results.reduce((n, r) => n + r.identified, 0),
    filedToCrm: filed,
    results,
  }
}

/**
 * Part 5: each board next to the jobs we carry, for the pitch, once a week. The open jobs in each state come from the figures the
 * board-figures cron already stores (org-job-stats:<ST>, the same count the state's public pages show), so nothing scans the job
 * table for them: one query returns ~55 small rows. Jobs from the board's own employers: one grouped count per 1,000 matched
 * companies (companyId index, a few thousand rows at most, ~60 B each). Where they out-list us: each listed employer's own count
 * (null when not matched to a company) and the board's gap (jobs at employers we carry none of), from the same counts; reads the
 * board's employers with jobs (~10,000 rows, ~100 B each, ~1 MB a week). Saved on each board and employer; nothing is counted
 * when a page opens.
 */
export async function compareBoardsWithOurJobs(): Promise<number> {
  const live = { status: 'approved', archivedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }
  const [boards, byState] = await Promise.all([
    prisma.competitorJobBoard.findMany({
      select: { id: true, states: true, employers: { where: { jobCount: { gt: 0 } }, select: { id: true, companyId: true, jobCount: true, inScopeJobCount: true, ourJobCount: true } } },
    }),
    prisma.$queryRaw<{ state: string; open: number | null }[]>`
      SELECT substring(key from 15) AS state, (payload->'stateJob'->>'open')::int AS open FROM "BoardFigure" WHERE key LIKE 'org-job-stats:%'`,
  ])
  const jobsByState = new Map(byState.filter((r) => r.open != null && /^[A-Z]{2}$/.test(r.state)).map((r) => [r.state, r.open!]))
  const companyIds = [...new Set(boards.flatMap((b) => b.employers.filter((e) => e.companyId).map((e) => e.companyId!)))]
  const byCompany: { companyId: string; state: string; count: number }[] = []
  for (let i = 0; i < companyIds.length; i += 1000) {
    const rows = await prisma.exclusiveJobPosting.groupBy({
      by: ['companyId', 'locationState'], where: { ...live, companyId: { in: companyIds.slice(i, i + 1000) }, locationState: { not: null } }, _count: { _all: true },
    })
    for (const r of rows) byCompany.push({ companyId: r.companyId!, state: r.locationState!, count: r._count._all })
  }
  const now = new Date()
  for (const b of boards) {
    const withCompany = b.employers.filter((e) => e.companyId)
    const c = boardComparison(b.states, jobsByState, new Set(withCompany.map((e) => e.companyId!)), byCompany)
    const gap = boardGap(b.states, b.employers, byCompany)
    await prisma.competitorJobBoard.update({ where: { id: b.id }, data: { ...c, gapJobCount: gap.gapJobCount, gapEmployerCount: gap.gapEmployerCount, gapInScopeJobCount: gap.gapInScopeJobCount, ourCountedAt: now } })
    // Each employer's own count, written only where it changed (most weeks, few do).
    const changed = b.employers.filter((e) => (gap.perEmployer.get(e.id) ?? null) !== e.ourJobCount)
    for (let i = 0; i < changed.length; i += 500) {
      const part = changed.slice(i, i + 500)
      await prisma.$executeRaw`
        UPDATE "CompetitorBoardEmployer" AS e SET "ourJobCount" = v.n
        FROM unnest(${part.map((x) => x.id)}::text[], ${part.map((x) => gap.perEmployer.get(x.id) ?? null)}::int[]) AS v(id, n)
        WHERE e.id = v.id`
    }
  }
  return boards.length
}

/** Adds a board (or returns the one already there) and reads it at once. */
export async function addCompetitorBoard(input: {
  competitorId: string; platform: BoardPlatform; organization: string; url: string; states: string[]
}): Promise<{ ok: true; boardId: string; created: boolean; read: BoardRefreshResult } | { ok: false; error: string }> {
  const root = boardRoot(input.url)
  if (!root) return { ok: false, error: 'That board address is not a web address. Paste the board link, for example https://jobs.example.org.' }
  if (!input.organization.trim()) return { ok: false, error: 'Add the organization that runs the board.' }
  const competitor = await prisma.productCompetitor.findUnique({ where: { id: input.competitorId }, select: { id: true } })
  if (!competitor) return { ok: false, error: 'Choose the competitor whose software runs the board.' }
  const existing = await prisma.competitorJobBoard.findUnique({ where: { url: root }, select: { id: true } })
  const board = existing ?? await prisma.competitorJobBoard.create({
    data: { competitorId: input.competitorId, platform: input.platform, organization: input.organization.trim(), url: root, states: input.states },
    select: { id: true },
  })
  const read = await refreshCompetitorBoard(board.id, { identifyLimit: 15, deadline: Date.now() + 45_000 })
  if (read.ok) await fileCompetitorBoardToCrm(board.id).catch((e: unknown) => console.error('competitor board CRM filing failed', root, e))
  return { ok: true, boardId: board.id, created: !existing, read }
}
