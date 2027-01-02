import 'server-only'
import { prisma } from '@/lib/prisma'
import { recordReaderRead } from '@/lib/jobs/reader-health'
import { lastFailureFor } from '@/lib/jobs/reader-health-rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, fetchText, judge, parseJobPostingLd, THIRTY_DAYS_MS, type FeedPosting, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { avatureJobLinks, firstUsPlace, parseAvaturePage, successFactorsPlace, parseSuccessFactorsPage, parseTaleoPage } from '@/lib/jobs/career-page-parsers'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { EMPLOYER_SITEMAP_BOARDS, type EmployerSitemapBoard } from '@/lib/jobs/employer-sitemap-boards'
import {
  AVATURE_MAX_PAGES, boardsForSitemapRun, isSitemapIndex, jobLinks, locsOf, heldJobs, robotsSitemaps, sitemapCandidates, SITEMAP_BUDGET_MS, SITEMAP_MAX_FILES, SITEMAP_MAX_NEW_PER_BOARD,
  SITEMAP_MIN_JOBS, SKIP_RETRY_DAYS,
} from '@/lib/jobs/employer-sitemap-rules'

// The employer sitemap feed (2026-12-19; SuccessFactors microdata, Taleo and Avature added 2026-12-20): one reader for large employers' career sites on any job system (Radancy, Avature, Eightfold,
// BrassRing, SuccessFactors, custom), through the sitemap of job pages and the JobPosting data on each page that Google for Jobs requires.
// Every 2 hours it reads a quarter of the boards (employer-sitemap-boards.ts). Per board:
//   - rows of any source whose link is still in the sitemap are confirmed open; ours that left it are archived;
//   - new links are fetched (up to SITEMAP_MAX_NEW_PER_BOARD), judged by the import screen like every feed, and added;
//   - a link fetched and not kept (outside the US, the screen, no JobPosting data) goes to FeedSkip and is not fetched again for 30 days.
// Database reads per run: per board, one url-prefix range of job rows (id, url, title, archivedAt, addedBy) and of FeedSkip (url).

const ADDED_BY = 'employer_sitemap_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Employer career site', sourceCategory: 'employer' }

export interface EmployerSitemapResult {
  boards: number
  boardsRead: number
  sitemapJobs: number
  confirmed: number
  archived: number
  candidates: number
  fetched: number
  created: number
  skipped: number
  stoppedAtBudget: boolean
  failedHosts: string[]
}

async function sitemapUrls(board: EmployerSitemapBoard, deadline: number): Promise<string[] | null> {
  const queue = [...board.sitemaps]
  if (queue.length === 0) {
    const robots = await fetchText(`https://${board.host}/robots.txt`, 15_000)
    queue.push(...(robots ? robotsSitemaps(robots) : []), `https://${board.host}/sitemap.xml`)
  }
  const seen = new Set<string>()
  const out: string[] = []
  let read = 0
  while (queue.length && seen.size < SITEMAP_MAX_FILES) {
    if (Date.now() > deadline) return null
    const sm = queue.shift()!
    if (seen.has(sm)) continue
    seen.add(sm)
    const xml = await fetchText(sm, 20_000)
    if (!xml) continue
    read++
    const locs = locsOf(xml)
    if (isSitemapIndex(xml)) queue.push(...locs)
    else out.push(...locs)
  }
  return read ? out : null
}

/** An Avature site's job links, from its search pages; complete when the list ended before the page cap. */
async function avatureLinks(board: EmployerSitemapBoard, deadline: number): Promise<{ links: string[]; complete: boolean } | null> {
  const base = board.search ?? `https://${board.host}/careers/SearchJobs/`
  const seen = new Set<string>()
  let offset = 0
  for (let page = 0; page < AVATURE_MAX_PAGES; page++) {
    if (Date.now() > deadline) return { links: [...seen], complete: false }
    const html = await fetchText(`${base}${base.includes('?') ? '&' : '?'}jobOffset=${offset}`, 20_000)
    if (html == null) return page ? { links: [...seen], complete: false } : null
    const found = avatureJobLinks(html, board.host).filter((u) => !seen.has(u))
    if (!found.length) return { links: [...seen], complete: true }
    found.forEach((u) => seen.add(u))
    offset += found.length
  }
  return { links: [...seen], complete: false }
}

function parsePage(board: EmployerSitemapBoard, page: string, url: string): FeedPosting | null {
  const p = (() => {
    switch (board.format) {
      case 'microdata': return parseSuccessFactorsPage(page) ?? parseJobPostingLd(page)
      case 'taleo': return parseTaleoPage(page, board.state ?? null)
      case 'avature': return parseJobPostingLd(page) ?? parseAvaturePage(page, { remoteUs: board.remoteUs })
      default: return parseJobPostingLd(page)
    }
  })()
  if (!p || p.state || board.format === 'taleo' || (board.format ?? 'jsonld') === 'jsonld') return p
  if (board.remoteUs && p.location === 'Remote, United States') return p
  // Structured data without a state (Deloitte's JSON-LD, some SuccessFactors pages): the labelled fields or address of a SuccessFactors
  // page, else the first US place the page names, else skip.
  const place = (board.format === 'microdata' ? successFactorsPlace(page, url, board.usOnly) : null) ?? firstUsPlace(page)
  return place ? { ...p, location: place.location, state: place.state, city: place.city } : null
}

/** Reader health: the site's refusal, when its last answer was one (fetchText notes each answer). */
const noteSitemapFailure = (board: EmployerSitemapBoard) =>
  recordReaderRead({ url: `https://${board.host}/`, employer: board.employer, ok: false, failure: lastFailureFor(`https://${board.host}/`) })

async function readBoard(board: EmployerSitemapBoard, deadline: number, now: Date, expiresAt: Date, res: EmployerSitemapResult, kept: KeptJob[]) {
  let links: string[]
  let complete = true
  if (board.format === 'avature') {
    const listed = await avatureLinks(board, deadline)
    if (!listed) { await noteSitemapFailure(board); res.failedHosts.push(board.host); return }
    links = listed.links
    complete = listed.complete
  } else {
    const urls = await sitemapUrls(board, deadline)
    if (!urls) { await noteSitemapFailure(board); res.failedHosts.push(board.host); return }
    links = jobLinks(urls, board.host, board.match)
  }
  if (links.length < SITEMAP_MIN_JOBS) { res.failedHosts.push(board.host); return }
  await recordReaderRead({ url: `https://${board.host}/`, employer: board.employer, ok: true })
  res.boardsRead++
  res.sitemapJobs += links.length
  const inSitemap = new Set(links)
  const prefix = `https://${board.host}/`
  const [onSite, skips, otherTitles] = await Promise.all([
    prisma.exclusiveJobPosting.findMany({ where: { url: { gte: prefix, lt: prefix + '\uffff' } }, select: { id: true, url: true, title: true, location: true, archivedAt: true, addedBy: true } }),
    prisma.feedSkip.findMany({ where: { url: { gte: prefix, lt: prefix + '\uffff' }, at: { gt: new Date(now.getTime() - SKIP_RETRY_DAYS * 86_400_000) } }, select: { url: true } }),
    // The employer's live jobs from its other job system (titles only, a bounded url-prefix range read each).
    Promise.all((board.alsoHeld ?? []).map((p) => prisma.exclusiveJobPosting.findMany({ where: { url: { gte: p, lt: p + '\uffff' }, archivedAt: null }, select: { title: true, location: true }, take: 5_000 }))),
  ])
  const at = new Date()
  res.confirmed += await stampVerified(onSite.filter((r) => !r.archivedAt && inSitemap.has(r.url)).map((r) => ({ url: r.url, at })))
  // The sitemap lists every job, US or not, so this site count can run above the US figure.
  await recordCoverage({ system: 'sitemap', host: board.host, employer: board.employer, siteJobs: links.length, prefix })
  const oursOpen = onSite.filter((r) => r.addedBy === ADDED_BY && !r.archivedAt)
  const stay = oursOpen.filter((r) => inSitemap.has(r.url)).map((r) => r.id)
  for (let i = 0; i < stay.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: stay.slice(i, i + 1000) } }, data: { lastConfirmedAt: at, expiresAt } })
  }
  const gone = oursOpen.filter((r) => !inSitemap.has(r.url)).map((r) => r.id)
  // A sitemap that suddenly lists under half of what we hold from it is a broken read, not most jobs closing.
  if (complete && gone.length && links.length >= oursOpen.length / 2) {
    const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
    res.archived += g.count
  }

  const held = new Set(onSite.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => r.url))
  const heldPosts = heldJobs([...onSite.filter((r) => !r.archivedAt), ...otherTitles.flat()])
  const skipped = new Set(skips.map((s) => s.url))
  const candidates = sitemapCandidates(links.filter((u) => !held.has(u) && !skipped.has(u)), { region: board.region, max: board.maxNew ?? SITEMAP_MAX_NEW_PER_BOARD })
  res.candidates += candidates.length
  const newSkips: { url: string; reason: string }[] = []
  for (const url of candidates) {
    if (Date.now() > deadline) { res.stoppedAtBudget = true; break }
    const page = await fetchText(url, 15_000)
    if (!page) continue // a failed fetch is not a verdict: try again next time
    res.fetched++
    const ld = parsePage(board, page, url)
    if (!ld) { newSkips.push({ url, reason: 'no_jobposting' }); continue }
    const posting = { ...ld, employer: board.employer }
    const v = judge(posting, now)
    if (!v.keep) { newSkips.push({ url, reason: v.reason }); continue }
    // The same job under another link already on the board (the crawler's copy): same employer site, same title.
    if (heldPosts.has(posting.title, posting.location)) { newSkips.push({ url, reason: 'duplicate' }); continue }
    heldPosts.add(posting.title, posting.location)
    kept.push({ url, posting, level: v.level, location: v.location, closesAt: posting.closesAt ?? null })
  }
  if (newSkips.length) {
    await prisma.$executeRaw`
      INSERT INTO "FeedSkip" (url, source, reason, at)
      SELECT u, ${ADDED_BY}, r, now() FROM unnest(${newSkips.map((s) => s.url)}::text[], ${newSkips.map((s) => s.reason)}::text[]) AS t(u, r)
      ON CONFLICT (url) DO UPDATE SET reason = EXCLUDED.reason, at = EXCLUDED.at`
    res.skipped += newSkips.length
  }
}

export async function runEmployerSitemapFeed(now = new Date(), opts: { boards?: readonly EmployerSitemapBoard[] } = {}): Promise<EmployerSitemapResult> {
  const deadline = Date.now() + SITEMAP_BUDGET_MS
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const boards = opts.boards ?? boardsForSitemapRun(EMPLOYER_SITEMAP_BOARDS, now)
  const res: EmployerSitemapResult = { boards: boards.length, boardsRead: 0, sitemapJobs: 0, confirmed: 0, archived: 0, candidates: 0, fetched: 0, created: 0, skipped: 0, stoppedAtBudget: false, failedHosts: [] }
  const kept: KeptJob[] = []
  let next = 0
  // One board at a time per worker, so a site is never fetched more than one page at a time.
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < boards.length) {
      const board = boards[next++]
      try { await readBoard(board, deadline, now, expiresAt, res, kept) } catch (e) { console.error('employer-sitemap-feed: board failed', board.host, e); res.failedHosts.push(board.host) }
    }
  }))
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies(kept.map((k) => k.posting.employer))
    const r = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: kept.map((k) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })),
    })
    res.created = r.count
  }
  captureServerEvent('system', 'employer_sitemap_feed_run', { ...res, failedHosts: res.failedHosts.length })
  return res
}
