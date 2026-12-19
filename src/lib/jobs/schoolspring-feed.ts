import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, judge, THIRTY_DAYS_MS, USER_AGENT, type FeedPosting, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { regionalPosting } from '@/lib/jobs/regional-ats-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { recordCoverage } from '@/lib/jobs/employer-coverage'
import { stampVerified } from '@/lib/jobs/liveness-store'
import {
  inWindow, SCHOOLSPRING_API, SCHOOLSPRING_LIST_BUDGET_MS, SCHOOLSPRING_MAX_NEW_PER_RUN, SCHOOLSPRING_MAX_PAGES, SCHOOLSPRING_PAGE,
  SCHOOLSPRING_TOTAL_BUDGET_MS, schoolSpringIdOf, schoolSpringUrl, yearlyPay, type SchoolSpringListJob,
} from '@/lib/jobs/schoolspring-feed-rules'

// The SchoolSpring feed (2026-12-19, Phase 5: education). SchoolSpring is the job board thousands of US school districts post to
// (teachers, counselors, administrators, district office staff). Its own search API, the call www.schoolspring.com's job search
// makes (robots.txt allows everything), lists every job newest first; the job's own call gives its full text and district.
// The crawler held ~175 open SchoolSpring jobs against ~45,000 shown in the last 120 days. Every 6 hours:
//   - jobs shown in the last 120 days are listed (~90 pages of 500); older "posted until filled" listings are left alone;
//   - jobs we hold under that link (any source) are confirmed open; an archived row that is listed again is reopened, unless it
//     was closed as a duplicate;
//   - when the whole window was read, our own rows no longer listed are archived;
//   - up to 400 new jobs a run that pass the import screen are added, each with its own job call (district, text, pay); a job whose
//     district page link we already hold is skipped.
// Database reads per run: the www.schoolspring.com url range (id, url, archivedAt, closeReason, addedBy), ~150 B a row: today ~1,500
// rows (~0.2 MB), at most ~50k (~7.5 MB); plus one url lookup per 400 new jobs. At 4 runs a day: under 30 MB a day.

const ADDED_BY = 'schoolspring_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'SchoolSpring', sourceCategory: 'public_sector' }
const PREFIX = 'https://www.schoolspring.com/'
const QUERY = 'domainName=www.schoolspring.com&keyword=&location=&category=&gradelevel=&jobtype=&organization='

export interface SchoolSpringFeedResult {
  pages: number
  listed: number
  confirmed: number
  reopened: number
  archived: number
  candidates: number
  details: number
  heldElsewhere: number
  created: number
  skippedByScreen: number
  complete: boolean
}

type Detail = {
  jobInfo?: {
    jobTitle?: string; jobDescription?: string | null; requirements?: string | null; infoURL?: string | null; displayDate?: string | null
    postDate?: string | null; jobTypeName?: string | null; payMin?: number | null; payMax?: number | null; employerName?: string | null
    displayEmployer?: string | null; contactCity?: string | null; stateName?: string | null; countryName?: string | null; closeDate?: string | null
  }
  jobLocations?: { displayLocation?: string | null }[]
}

async function getJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const r = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
    if (!r.ok) return null
    const d = (await r.json()) as { success?: boolean; value?: T }
    return d.success && d.value != null ? d.value : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function postingOf(j: SchoolSpringListJob, d: Detail): FeedPosting | null {
  const info = d.jobInfo
  if (!info || (info.countryName && info.countryName !== 'United States')) return null
  const employer = (info.employerName || j.employer || '').trim()
  const location = d.jobLocations?.find((l) => l.displayLocation && !/multiple/i.test(l.displayLocation))?.displayLocation
    ?? (j.location && !/multiple/i.test(j.location) ? j.location : null)
    ?? [info.contactCity, info.stateName].filter(Boolean).join(', ')
  if (!employer || !location) return null
  const html = [info.jobDescription, info.requirements && `Requirements<br>${info.requirements}`].filter(Boolean).join('<br>')
  const p = regionalPosting(employer, info.jobTitle || j.title || '', location, html, info.displayDate ?? info.postDate ?? j.displayDate, info.jobTypeName)
  const pay = p.salaryMin == null ? yearlyPay(info.payMin, info.payMax) : null
  const closes = info.closeDate ? new Date(info.closeDate) : null
  return {
    ...p,
    ...(pay ? { salaryMin: pay.min, salaryMax: pay.max } : {}),
    closesAt: closes && !Number.isNaN(closes.getTime()) && closes.getFullYear() < 2049 ? closes : null,
  }
}

export async function runSchoolSpringFeed(now = new Date()): Promise<SchoolSpringFeedResult> {
  const started = Date.now()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const res: SchoolSpringFeedResult = { pages: 0, listed: 0, confirmed: 0, reopened: 0, archived: 0, candidates: 0, details: 0, heldElsewhere: 0, created: 0, skippedByScreen: 0, complete: false }
  const jobs = new Map<string, SchoolSpringListJob>()
  for (let page = 1; page <= SCHOOLSPRING_MAX_PAGES; page++) {
    if (Date.now() - started > SCHOOLSPRING_LIST_BUDGET_MS) break
    const v = await getJson<{ jobsList?: SchoolSpringListJob[] }>(`${SCHOOLSPRING_API}/GetPagedJobsWithSearch?${QUERY}&swLat=&swLon=&neLat=&neLon=&page=${page}&size=${SCHOOLSPRING_PAGE}&sortDateAscending=false`)
    if (!v?.jobsList) break
    res.pages += 1
    let older = false
    for (const j of v.jobsList) {
      if (!inWindow(j.displayDate, now)) { older = true; continue }
      if (j.jobId && j.title) jobs.set(String(j.jobId), j)
    }
    if (older || v.jobsList.length < SCHOOLSPRING_PAGE) { res.complete = true; break }
  }
  res.listed = jobs.size
  if (!jobs.size) { captureServerEvent('system', 'schoolspring_feed_run', { ...res }); return res }

  const held = await prisma.exclusiveJobPosting.findMany({
    where: { url: { gte: PREFIX, lt: PREFIX + '\uffff' } },
    select: { id: true, url: true, archivedAt: true, closeReason: true, addedBy: true },
  })
  const listed = (url: string) => { const id = schoolSpringIdOf(url); return !!id && jobs.has(id) }
  const at = new Date()
  res.confirmed = await stampVerified(held.filter((r) => !r.archivedAt && listed(r.url)).map((r) => ({ url: r.url, at })))
  const reopen = held.filter((r) => r.archivedAt && r.closeReason !== 'duplicate' && listed(r.url)).map((r) => r.id)
  for (let i = 0; i < reopen.length; i += 1000) {
    const r = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: reopen.slice(i, i + 1000) } }, data: { archivedAt: null, closeReason: null, lastVerifiedAt: at, lastConfirmedAt: at, expiresAt } })
    res.reopened += r.count
  }
  const ours = held.filter((r) => r.addedBy === ADDED_BY)
  const ourLive = ours.filter((r) => !r.archivedAt && listed(r.url)).map((r) => r.id)
  for (let i = 0; i < ourLive.length; i += 1000) {
    await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: ourLive.slice(i, i + 1000) } }, data: { lastConfirmedAt: at, expiresAt } })
  }
  if (res.complete) {
    await recordCoverage({ system: 'schoolspring', host: 'www.schoolspring.com', employer: 'SchoolSpring (all districts)', siteJobs: jobs.size, prefix: PREFIX })
    const open = ours.filter((r) => !r.archivedAt)
    const gone = open.filter((r) => !listed(r.url)).map((r) => r.id)
    // A list that suddenly holds none of our jobs is a broken read, not every job closing.
    if (gone.length && gone.length < open.length) {
      for (let i = 0; i < gone.length; i += 1000) {
        const g = await prisma.exclusiveJobPosting.updateMany({ where: { id: { in: gone.slice(i, i + 1000) } }, data: { archivedAt: at, closeReason: 'removed' } })
        res.archived += g.count
      }
    }
  }

  // New: no row of any source holds the link (archived rows were reopened above, or are duplicates).
  const heldIds = new Set(held.map((r) => schoolSpringIdOf(r.url)).filter(Boolean) as string[])
  const candidates = [...jobs.entries()]
    .filter(([id, j]) => !heldIds.has(id) && screenImportedJob(j.title ?? '', j.location && !/multiple/i.test(j.location) ? j.location : null, { companyName: j.employer ?? undefined }).keep)
    .slice(0, SCHOOLSPRING_MAX_NEW_PER_RUN)
  res.candidates = candidates.length
  const fetched: { id: string; posting: FeedPosting; infoUrl: string | null }[] = []
  let next = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < candidates.length) {
      if (Date.now() - started > SCHOOLSPRING_TOTAL_BUDGET_MS) return
      const [id, j] = candidates[next++]
      const d = await getJson<Detail>(`${SCHOOLSPRING_API}/${id}?domainName=www.schoolspring.com`)
      if (!d) continue
      res.details += 1
      const posting = postingOf(j, d)
      if (posting) fetched.push({ id, posting, infoUrl: d.jobInfo?.infoURL?.trim() || null })
    }
  }))
  // The same job held under the district's own job page (TalentEd, AppliTrack and the like) is not added twice.
  const infoUrls = fetched.map((f) => f.infoUrl).filter(Boolean) as string[]
  const elsewhere = new Set(infoUrls.length
    ? (await prisma.exclusiveJobPosting.findMany({ where: { url: { in: infoUrls } }, select: { url: true } })).map((r) => r.url)
    : [])
  const kept: KeptJob[] = []
  for (const f of fetched) {
    if (f.infoUrl && elsewhere.has(f.infoUrl)) { res.heldElsewhere += 1; continue }
    const v = judge(f.posting, now)
    if (!v.keep) { res.skippedByScreen += 1; continue }
    kept.push({ url: schoolSpringUrl(f.id), posting: f.posting, level: v.level, location: v.location })
  }
  // A close date the district set, when it falls inside the usual 30 days.
  const expiryOf = (c: Date | null | undefined) => (c && c > now && c < expiresAt ? c : expiresAt)
  if (kept.length) {
    const companyIds = await linkPostingsToCompanies(kept.map((k) => k.posting.employer))
    for (let i = 0; i < kept.length; i += 500) {
      const r = await prisma.exclusiveJobPosting.createMany({
        skipDuplicates: true,
        data: kept.slice(i, i + 500).map((k) => ({ ...boardRow(k, SRC, now, expiryOf(k.posting.closesAt)), companyId: companyIds.get(k.posting.employer) ?? null })),
      })
      res.created += r.count
    }
  }
  captureServerEvent('system', 'schoolspring_feed_run', { ...res })
  return res
}
