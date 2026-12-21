import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, THIRTY_DAYS_MS, USER_AGENT, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { amazonPath, amazonPosting, amazonUrl, type AmazonJob } from '@/lib/jobs/regional-ats-core'
import { US_STATE_NAMES } from '@/lib/jobs/phenom-feed-rules'
import { AMAZON_LIST_BUDGET_MS, AMAZON_MAX_NEW_PER_RUN, AMAZON_PAGE, AMAZON_RESULT_CAP, amazonIdOf, isUsAmazonLocation } from '@/lib/jobs/amazon-feed-rules'

// The national Amazon feed (2026-12-19). Amazon is the largest US employer we read, and its own job search
// (www.amazon.jobs/en/search.json, the request amazon.jobs's search page makes; robots.txt allows it) answers with each job's full text.
// The crawler held ~6,500 open Amazon jobs against well over 10,000 US openings. Every 3 hours:
//   - the US is listed state by state (a search answers at most 10,000 results), four states at a time;
//   - jobs we already hold under any source (the crawler writes the same /en/jobs/<id>/<title> links) are confirmed open;
//   - when every state was read, our own rows no longer listed are archived;
//   - new US jobs that pass the import screen are added with the text the search gave (no page fetch).
// Database reads per run: the www.amazon.jobs url range (id, url, archivedAt, addedBy): ~13k narrow rows (~150 B), ~2 MB a run,
// ~16 MB a day. Requests per run: ~250 search pages.

const ADDED_BY = 'amazon_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'Amazon', sourceCategory: 'employer' }
const BOARD = { employer: 'Amazon', place: 'United States', cities: [] as string[] }

export interface AmazonFeedResult {
  states: number
  statesRead: number
  pages: number
  usJobs: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  created: number
  skippedByScreen: number
  complete: boolean
}

async function searchPage(state: string, offset: number): Promise<{ hits: number; jobs: AmazonJob[] } | null> {
  const q = new URLSearchParams({ 'normalized_country_code[]': 'USA', 'normalized_state_name[]': state, result_limit: String(AMAZON_PAGE), offset: String(offset), sort: 'recent' })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const r = await fetch(`https://www.amazon.jobs/en/search.json?${q}`, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
    if (!r.ok) return null
    const d = (await r.json()) as { hits?: number; jobs?: AmazonJob[] }
    return d.jobs ? { hits: d.hits ?? 0, jobs: d.jobs } : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function runAmazonFeed(now = new Date()): Promise<AmazonFeedResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const res: AmazonFeedResult = { states: US_STATE_NAMES.length, statesRead: 0, pages: 0, usJobs: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, created: 0, skippedByScreen: 0, complete: false }
  const jobs = new Map<string, AmazonJob>()
  let siteJobs = 0
  let complete = true
  // A different first state each run, so a run cut short by the budget still covers every state over a day.
  const start = Math.floor(now.getTime() / 10_800_000) % US_STATE_NAMES.length
  const states = [...US_STATE_NAMES.slice(start), ...US_STATE_NAMES.slice(0, start)]
  let next = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < states.length) {
      const state = states[next++]
      let ok = true
      for (let offset = 0; offset < AMAZON_RESULT_CAP; offset += AMAZON_PAGE) {
        if (Date.now() - started > AMAZON_LIST_BUDGET_MS) { ok = false; break }
        const p = await searchPage(state, offset)
        if (!p) { ok = false; break }
        res.pages += 1
        if (offset === 0) siteJobs += p.hits
        for (const j of p.jobs) if (j.id_icims && j.title && isUsAmazonLocation(j.normalized_location)) jobs.set(j.id_icims, j)
        if (p.hits > AMAZON_RESULT_CAP) ok = false
        if (p.jobs.length < AMAZON_PAGE || offset + AMAZON_PAGE >= p.hits) break
      }
      if (ok) res.statesRead += 1
      else complete = false
    }
  }))
  res.complete = complete
  res.usJobs = jobs.size
  if (!jobs.size) { captureServerEvent('system', 'amazon_feed_run', { ...res }); return res }

  const prefix = 'https://www.amazon.jobs/'
  const held = await prisma.exclusiveJobPosting.findMany({
    where: { url: { gte: prefix, lt: prefix + '\uffff' } },
    select: { id: true, url: true, archivedAt: true, addedBy: true },
  })
  const idOf = new Map(held.map((r) => [r.id, amazonIdOf(r.url)]))
  const isListed = (rowId: string) => { const id = idOf.get(rowId); return !!id && jobs.has(id) }
  const at = new Date()
  res.confirmed = await stampVerified(held.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => ({ url: r.url, at })))
  const ours = held.filter((r) => r.addedBy === ADDED_BY)
  const revive = ours.filter((r) => r.archivedAt && isListed(r.id)).map((r) => r.id)
  if (revive.length) {
    const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: revive } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
    res.revived = r.count
  }
  const ourLive = ours.filter((r) => !r.archivedAt && isListed(r.id)).map((r) => r.id)
  for (let i = 0; i < ourLive.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive.slice(i, i + 1000) } }, data: { lastConfirmedAt: at, expiresAt } })
  }
  if (complete) await recordCoverage({ system: 'amazon', host: 'www.amazon.jobs', employer: 'Amazon', siteJobs, prefix })
  if (complete) {
    const open = ours.filter((r) => !r.archivedAt)
    const gone = open.filter((r) => !isListed(r.id)).map((r) => r.id)
    // A list that suddenly holds none of our jobs is a broken read, not every job closing.
    if (gone.length && gone.length < open.length) {
      const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone } }, data: { archivedAt: at, closeReason: 'removed' } })
      res.archived = g.count
    }
  }

  // New: no open row of any source holds the job id (our own archived rows count as held: revived above).
  const heldIds = new Set(held.filter((r) => !r.archivedAt || r.addedBy === ADDED_BY).map((r) => amazonIdOf(r.url)).filter(Boolean) as string[])
  const candidates = [...jobs.values()]
    .filter((j) => !heldIds.has(j.id_icims) && screenImportedJob(j.title, j.normalized_location ?? null, { companyName: 'Amazon' }).keep)
    .slice(0, AMAZON_MAX_NEW_PER_RUN)
  res.candidates = candidates.length
  const kept: KeptJob[] = []
  for (const j of candidates) {
    const posting = amazonPosting(BOARD, j)
    const v = judge(posting, now)
    if (!v.keep) { res.skippedByScreen += 1; continue }
    kept.push({ url: amazonUrl(amazonPath(j)), posting, level: v.level, location: v.location })
  }
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies(['Amazon'])
    for (let i = 0; i < kept.length; i += 500) {
      const r = await prisma.exclusiveJobPosting.createMany({
        skipDuplicates: true,
        data: kept.slice(i, i + 500).map((k) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get('Amazon') ?? null })),
      })
      res.created += r.count
    }
  }
  captureServerEvent('system', 'amazon_feed_run', { ...res })
  return res
}
