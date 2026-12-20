import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { linkPostingsToCompanies } from '@/lib/companies/posting-company'
import { boardRow, fetchText, judge, THIRTY_DAYS_MS, type FeedPosting, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { stampVerified } from '@/lib/jobs/liveness-store'
import { APPLITRACK_DISTRICTS } from '@/lib/jobs/applitrack-districts'
import {
  APPLITRACK_BUDGET_MS, APPLITRACK_GROUPS, APPLITRACK_HOST, APPLITRACK_MAX_NEW_PER_RUN, appliTrackEmploymentType, appliTrackGroupOf,
  appliTrackJobUrl, appliTrackKeyOf, appliTrackListUrl, appliTrackSkip, parseAppliTrackList, type AppliTrackDistrict, type AppliTrackPosting,
} from '@/lib/jobs/applitrack-rules'

// The AppliTrack (Frontline) feed (owner, 2026-12-20: "build ... AppliTrack readers"). Several thousand school districts post their
// jobs on AppliTrack (teachers, principals, counselors, nurses, directors, IT, finance); the board held a few hundred of them, all from
// the Mac crawler. Each run reads one sixth of the districts in APPLITRACK_DISTRICTS (`www.applitrack.com/<slug>/onlineapp/jobpostings/
// Output.asp?all=1`, the district's whole list with each posting's text in one response, so no detail requests):
//   - jobs we already hold (any source, matched on district and AppliTrackJobId) are confirmed open;
//   - when a district's list was read whole, our own rows it no longer lists are archived;
//   - new jobs pass the same import screen and feed rules as every feed (plus no substitutes, coaching stipends or internal-only calls)
//     and are added, up to 1,000 a run.
// Database reads per run: each district's url range (id, url, archivedAt, addedBy, ~150 B), about 90 districts and a few thousand rows
// = under 1 MB a run, 6 runs a day = under 6 MB a day. Requests per run: 1 per district (~90).

const ADDED_BY = 'applitrack_feed'
const SRC = { addedBy: ADDED_BY, sourceName: 'AppliTrack', sourceCategory: 'employer' }

export interface AppliTrackFeedResult {
  group: number
  districts: number
  districtsComplete: number
  listed: number
  confirmed: number
  archived: number
  revived: number
  candidates: number
  created: number
  skippedByRule: number
  skippedByScreen: number
  stoppedAtBudget: boolean
  failed: string[]
}

function postingOf(d: AppliTrackDistrict, p: AppliTrackPosting): FeedPosting {
  const state = /,\s*([A-Z]{2})$/.exec(d.home)?.[1] ?? (/^[A-Z]{2}$/.test(d.home) ? d.home : null)
  return {
    title: p.title,
    employer: d.employer,
    location: d.home,
    state,
    city: d.home.includes(',') ? d.home.split(',')[0].trim() : null,
    description: p.description,
    postedAt: p.postedAt,
    closesAt: p.closesAt,
    employmentType: appliTrackEmploymentType(p.title, p.description),
    salaryMin: null,
    salaryMax: null,
  }
}

/** The run's group: one sixth of the districts, by the hour (the cron runs every 4 hours). */
export function appliTrackGroupFor(now: Date): number {
  return Math.floor(now.getUTCHours() / 4) % APPLITRACK_GROUPS
}

export async function runAppliTrackFeed(now = new Date(), opts: { districts?: readonly AppliTrackDistrict[]; group?: number } = {}): Promise<AppliTrackFeedResult> {
  const started = Date.now()
  const group = opts.group ?? appliTrackGroupFor(now)
  const districts = opts.districts ?? APPLITRACK_DISTRICTS.filter((d) => appliTrackGroupOf(d.slug) === group)
  const res: AppliTrackFeedResult = {
    group, districts: districts.length, districtsComplete: 0, listed: 0, confirmed: 0, archived: 0, revived: 0, candidates: 0, created: 0,
    skippedByRule: 0, skippedByScreen: 0, stoppedAtBudget: false, failed: [],
  }
  const kept: KeptJob[] = []
  const at = new Date()
  const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS)
  const confirm: { url: string; at: Date }[] = []
  const revive: string[] = []
  const ourLive: string[] = []
  const gone: string[] = []
  let next = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < districts.length) {
      if (Date.now() - started > APPLITRACK_BUDGET_MS) { res.stoppedAtBudget = true; return }
      const d = districts[next++]
      const prefix = `${APPLITRACK_HOST}${d.slug}/`
      const [js, held] = await Promise.all([
        fetchText(appliTrackListUrl(d.slug), 60_000),
        prisma.exclusiveJobPosting.findMany({
          where: { url: { gte: prefix, lt: prefix + '\uffff' } },
          select: { id: true, url: true, archivedAt: true, addedBy: true },
        }),
      ])
      const list = js ? parseAppliTrackList(js) : null
      if (!list?.complete) { res.failed.push(d.slug); continue }
      res.districtsComplete += 1
      res.listed += list.postings.length
      const byKey = new Map<string, typeof held>()
      for (const r of held) {
        const k = appliTrackKeyOf(r.url)
        if (k) byKey.set(k, [...(byKey.get(k) ?? []), r])
      }
      const listed = new Set<string>()
      for (const p of list.postings) {
        const key = `${d.slug.toLowerCase()}#${p.id}`
        listed.add(key)
        const rows = byKey.get(key)
        if (rows?.some((x) => !x.archivedAt || x.addedBy === ADDED_BY)) continue
        if (appliTrackSkip(p)) { res.skippedByRule += 1; continue }
        res.candidates += 1
        if (kept.length >= APPLITRACK_MAX_NEW_PER_RUN) continue
        const posting = postingOf(d, p)
        const v = judge(posting, now)
        if (!v.keep) { res.skippedByScreen += 1; continue }
        kept.push({ url: appliTrackJobUrl(d.slug, p.id), posting, level: v.level, location: v.location, closesAt: posting.closesAt })
      }
      for (const r of held) {
        const k = appliTrackKeyOf(r.url)
        if (!k) continue
        if (listed.has(k)) {
          if (!r.archivedAt) confirm.push({ url: r.url, at })
          if (r.addedBy === ADDED_BY) (r.archivedAt ? revive : ourLive).push(r.id)
        } else if (r.addedBy === ADDED_BY && !r.archivedAt && list.postings.length) gone.push(r.id)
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
    const r = await prisma.exclusiveJobPosting.createMany({
      skipDuplicates: true,
      data: kept.map((k) => ({ ...boardRow(k, SRC, now, expiresAt), companyId: companyIds.get(k.posting.employer) ?? null })),
    })
    res.created = r.count
  }
  captureServerEvent('system', 'applitrack_feed_run', { ...res, failed: res.failed.length })
  return res
}
