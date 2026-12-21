import 'server-only'
import type { InstitutionOrgType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { regionFromProfileAreas } from '@/lib/warn/region-export-rules'
import { readCampaignLinks } from '@/lib/workforce/edo-reports'
import { trackedMarketCodes } from '@/lib/workforce/org-markets-rules'
import { regionForOrg } from '@/lib/regions/region-org'
import { regionJobCounts } from '@/lib/regions/region-board-server'
import { listOpenOpportunities, type StoredOpportunity } from '@/lib/funding-opportunities/store'
import { fitsEconomicDevelopment, inStateScope, matchesOrgKinds } from '@/lib/funding-opportunities/eligibility'
import { kindsForOrgType, orgState } from '@/lib/workforce/region-funding'
import { openJobsByCounty } from '@/lib/workforce/county-context-data'
import { readLocal } from '@/lib/workforce/local'
import { bumpOrgCounter, dailyDone, markDailyDone, notifyOrg, swapOrgCounter } from './org-notifications'
import { campaignText, isMilestone, jobsCountText, layoffText, metroAreas, noticeMatch, regionJobCount, statesOf, type OrgRegions } from './org-feed-rules'
import { AI_BUDGET_HREF, type AiBudgetKind } from './org-feed-kinds'
import countyNamesJson from './data/county-names.json'
import metroCompare from '@/lib/workforce/data/metro-compare.json'

// The writers behind the org feed. Each is called where its event already happens, or from the hourly org-feed job (bundle-hourly-light),
// which reads only what is new. Every writer is idempotent (notifyOrg's dedupeKey) and never throws into its caller.
//
// Data use of the hourly job (see the PR):
//   - the workforce organizations' region and tracked markets: one narrow raw read (id, slug, orgType, two small JSON paths), a few hundred rows × ~300 B
//   - WARN notices fetched in the last 3 hours in those states: usually 0-50 narrow rows (~150 B), at most 1,000, by the fetchedAt index
//   - once a day: up to 500 open funding rows (~400 B) and the county job counts (one grouped read, a few thousand ~40 B rows)
// About 3 MB a day in all.

const countyNames = countyNamesJson as Record<string, string>
const METROS = (metroCompare as { metros: { c: string; n: string; f: string[] }[] }).metros
const NEW_NOTICE_WINDOW_MS = 3 * 3_600_000
const NOTICE_READ_CAP = 1_000
const FUNDING_WINDOW_MS = 7 * 86_400_000
const FUNDING_PER_ORG_PER_DAY = 5

export interface FeedOrg {
  id: string
  slug: string
  orgType: InstitutionOrgType
  regions: OrgRegions
  state: string | null
  place: string | null
  profile: unknown
  enabledFeatures: unknown
}

export function regionsOf(profile: unknown, enabledFeatures: unknown, orgType: string | null = null): OrgRegions {
  const own = regionFromProfileAreas(regionAreas(readProfile(profile).region))
  const tracked = trackedMarketCodes(enabledFeatures, orgType).slice(0, 12).map((cbsa) => ({ cbsa, name: METROS.find((m) => m.c === cbsa)?.n ?? cbsa, areas: metroAreas(cbsa, METROS, countyNames) }))
  return { own, tracked }
}

/** The workforce organizations (every type but colleges), with only the parts of their settings the feed reads. */
export async function loadFeedOrgs(): Promise<FeedOrg[]> {
  const rows = await prisma.$queryRaw<{ id: string; slug: string; orgType: InstitutionOrgType; region: unknown; trackedMarkets: unknown; local: unknown; regionBoard: unknown }[]>`
    SELECT "id", "slug", "orgType", "profile"->'region' AS "region", "enabledFeatures"->'trackedMarkets' AS "trackedMarkets", "enabledFeatures"->'local' AS "local", "enabledFeatures"->'regionBoard' AS "regionBoard"
      FROM "Institution" WHERE "orgType" <> 'COLLEGE' LIMIT 5000`
  return rows.map((r) => {
    const profile = { region: r.region ?? undefined }
    const enabledFeatures = { trackedMarkets: r.trackedMarkets ?? undefined, local: r.local ?? undefined, regionBoard: r.regionBoard ?? undefined }
    const local = readLocal(enabledFeatures)
    return { id: r.id, slug: r.slug, orgType: r.orgType, regions: regionsOf(profile, enabledFeatures, r.orgType), state: orgState({ profile, enabledFeatures }), place: local?.anchorCity ?? null, profile, enabledFeatures }
  })
}

// ── Layoffs ─────────────────────────────────────────────────────────────

/** New WARN notices (fetched in the window) in each organization's region or tracked markets. */
export async function notifyRegionLayoffs(orgs: FeedOrg[], now = new Date()): Promise<{ read: number; written: number }> {
  const withRegion = orgs.filter((o) => o.regions.own.length || o.regions.tracked.some((t) => t.areas.length))
  const states = statesOf(withRegion.map((o) => o.regions))
  if (!states.length) return { read: 0, written: 0 }
  const notices = await prisma.warnNotice.findMany({
    where: { fetchedAt: { gt: new Date(now.getTime() - NEW_NOTICE_WINDOW_MS) }, state: { in: states }, dismissedAt: null },
    orderBy: [{ fetchedAt: 'asc' }, { id: 'asc' }],
    take: NOTICE_READ_CAP,
    select: { id: true, employer: true, state: true, county: true, employees: true, noticeDate: true, company: { select: { name: true } }, companyMatchStatus: true },
  })
  let written = 0
  for (const o of withRegion) {
    for (const n of notices) {
      const match = noticeMatch(n, o.regions)
      if (!match) continue
      const employer = n.companyMatchStatus === 'MATCHED' && n.company?.name ? n.company.name : n.employer
      const text = layoffText({ ...n, employer }, match)
      if (await notifyOrg(o.id, { kind: 'layoff', ...text, href: '/hub/layoffs', dedupeKey: `layoff:${n.id}`, meta: { noticeId: n.id, employees: n.employees, via: match.via, ...(match.via === 'market' ? { cbsa: match.cbsa } : {}) } })) written++
    }
  }
  return { read: notices.length, written }
}

// ── Funding ─────────────────────────────────────────────────────────────

export function fundingFor(o: Pick<FeedOrg, 'orgType' | 'state'>, open: StoredOpportunity[], now = new Date()): StoredOpportunity[] {
  const kinds = kindsForOrgType(o.orgType)
  if (!kinds.length) return []
  return open
    .filter((f) => f.postedAt && now.getTime() - new Date(f.postedAt).getTime() <= FUNDING_WINDOW_MS)
    .filter((f) => matchesOrgKinds({ eligibility: f.eligibility, kinds: f.applicantKinds }, kinds) && inStateScope(f.states, o.state))
    // An economic development organization hears about economic and workforce development money only (eligibility.ts).
    .filter((f) => o.orgType !== 'ECONOMIC_DEVELOPMENT' || fitsEconomicDevelopment(f))
    .slice(0, FUNDING_PER_ORG_PER_DAY)
}

const money = (n: number | null) => (n ? `up to $${n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : `${Math.round(n / 1000)}K`}` : null)

async function notifyFunding(o: FeedOrg, open: StoredOpportunity[], now: Date): Promise<number> {
  let written = 0
  for (const f of fundingFor(o, open, now)) {
    const closes = f.closesAt ? `closes ${new Date(f.closesAt).toISOString().slice(0, 10)}` : null
    const body = [`${f.agency}`, money(f.awardCeiling), closes].filter(Boolean).join(' · ')
    if (await notifyOrg(o.id, { kind: 'funding', title: `New funding: ${f.title}`, body: `You could apply or partner. ${body}.`, href: '/workforce-hub/grantlist', dedupeKey: `funding:${f.id}`, meta: { opportunityId: f.id } })) written++
  }
  return written
}

// ── Region job count ────────────────────────────────────────────────────

async function notifyJobCount(o: FeedOrg, byFips: Map<string, number>, day: string): Promise<boolean> {
  // An organization with a region board counts what the board shows (the shared snapshot, no read of its own), so the feed,
  // Admin and the public board say the same number; the rest sum the county job figure over their counties.
  const region = regionForOrg(o.enabledFeatures)
  const n = region ? await regionJobCounts(region).then((c) => c.total).catch(() => null) : regionJobCount(o.regions.own, byFips, countyNames)
  if (n === null) return false
  const swapped = await swapOrgCounter(o.id, 'jobs:region', n)
  if (!swapped) return false
  // A count from more than two days ago is not "yesterday": start over.
  const previous = swapped.previousAt && Date.now() - swapped.previousAt.getTime() < 2.5 * 86_400_000 ? swapped.previous : null
  const text = jobsCountText(n, previous, o.place ?? 'your region')
  if (!text) return false
  return notifyOrg(o.id, { kind: 'jobs_count', ...text, href: '/hub/regionjobs', dedupeKey: `jobs:${day}`, meta: { count: n, previous } })
}

// ── The hourly job ──────────────────────────────────────────────────────

const yyyymmdd = (d: Date) => Number(d.toISOString().slice(0, 10).replace(/-/g, ''))

/** The hourly org-feed job: new layoffs every hour; funding and the region job count once a day per organization. */
export async function runOrgFeed(now = new Date()) {
  const orgs = await loadFeedOrgs()
  const layoffs = await notifyRegionLayoffs(orgs, now)
  // Once a day, after 11:00 UTC (the morning's job imports are in): the organizations not yet done today.
  const today = yyyymmdd(now)
  let due: FeedOrg[] = []
  if (now.getUTCHours() >= 11) {
    const done = await dailyDone(today)
    due = done ? orgs.filter((o) => !done.has(o.id) && (o.state || o.regions.own.length)) : []
    if (due.length) await markDailyDone(due.map((o) => o.id), today)
  }
  let funding = 0
  let jobs = 0
  if (due.length) {
    const [open, byFips] = await Promise.all([
      listOpenOpportunities({ audience: 'CUSTOMERS', limit: 500, now }).catch(() => [] as StoredOpportunity[]),
      due.some((o) => o.regions.own.some((a) => a.counties.length)) ? openJobsByCounty().catch(() => new Map<string, number>()) : Promise.resolve(new Map<string, number>()),
    ])
    const day = now.toISOString().slice(0, 10)
    for (const o of due) {
      funding += await notifyFunding(o, open, now)
      if ((byFips.size || regionForOrg(o.enabledFeatures)) && (await notifyJobCount(o, byFips, day))) jobs++
    }
  }
  return { orgs: orgs.length, noticesRead: layoffs.read, layoffs: layoffs.written, dailyDue: due.length, funding, jobs }
}

// ── Event writers (called where the event happens) ──────────────────────

/** A member company posted a job that waits for the organization's review. */
export async function notifyJobWaiting(institutionId: string, p: { id: string; title: string; companyName: string; isPublic: boolean }) {
  await notifyOrg(institutionId, {
    kind: 'job_waiting',
    title: `${p.companyName} posted “${p.title}”`,
    body: `Waiting for your review before NextChapter checks it${p.isPublic ? ' and it goes on the public board' : ' and your group sees it'}.`,
    href: '/hub/employerjobs',
    dedupeKey: `job_waiting:${p.id}`,
    meta: { postingId: p.id },
  })
}

/** NextChapter approved jobs; the ones posted through or for an organization tell it they are live. One narrow read. */
export async function notifyJobsLive(postingIds: string[]) {
  if (!postingIds.length) return
  try {
    const rows = await prisma.exclusiveJobPosting.findMany({
      where: { id: { in: postingIds.slice(0, 500) }, status: 'approved', OR: [{ postedThroughInstitutionId: { not: null } }, { institutionScopeId: { not: null } }] },
      select: { id: true, title: true, companyName: true, postedThroughInstitutionId: true, institutionScopeId: true },
      take: 500,
    })
    for (const r of rows) {
      const institutionId = r.postedThroughInstitutionId ?? r.institutionScopeId
      if (!institutionId) continue
      const isPublic = !r.institutionScopeId
      await notifyOrg(institutionId, {
        kind: 'job_live',
        title: `“${r.title}” at ${r.companyName} is live`,
        body: isPublic ? 'NextChapter approved it; it is on the public board, marked as posted through you.' : 'NextChapter approved it; your group sees it now.',
        href: '/hub/employerjobs',
        dedupeKey: `job_live:${r.id}`,
        meta: { postingId: r.id },
      })
    }
  } catch (e) {
    console.error('[org-feed] notifyJobsLive failed', e instanceof Error ? e.message : e)
  }
}

/** Someone joined through the welcome flow, and the campaign link they came through, if any. */
export async function notifyMemberJoined(institutionId: string, m: { memberId: string; firstName: string | null; campaignLink: string | null }) {
  const label = m.campaignLink ? await campaignLabel(institutionId, m.campaignLink) : null
  await notifyOrg(institutionId, {
    kind: 'member_joined',
    title: `${m.firstName?.trim() || 'Someone'} joined`,
    body: label ? `Signed up through your campaign link “${label}”.` : 'Accepted your invitation and set up their account.',
    href: '/hub/participants',
    dedupeKey: `member_joined:${m.memberId}`,
    meta: { memberId: m.memberId, ...(m.campaignLink ? { campaignLink: m.campaignLink } : {}) },
  })
  if (m.campaignLink) await campaignMilestone(institutionId, m.campaignLink, 'signup', label)
}

/** A campaign link was opened (not by a crawler). Counts it; the first visit and the milestones get an item. */
export async function notifyCampaignVisit(institutionId: string, link: { key: string; label: string }) {
  await campaignMilestone(institutionId, link.key, 'visit', link.label)
}

async function campaignLabel(institutionId: string, key: string): Promise<string> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } }).catch(() => null)
  return readCampaignLinks(inst?.enabledFeatures).find((l) => l.key === key)?.label ?? key
}

async function campaignMilestone(institutionId: string, key: string, kind: 'visit' | 'signup', label: string | null) {
  const n = await bumpOrgCounter(institutionId, `campaign:${key}:${kind}s`)
  if (n === null || !isMilestone(n)) return
  const text = campaignText(kind, label ?? (await campaignLabel(institutionId, key)), n)
  await notifyOrg(institutionId, { kind: kind === 'visit' ? 'campaign_visit' : 'campaign_signup', ...text, href: '/workforce-hub/board?r=campaign', dedupeKey: `campaign:${key}:${kind}:${n}`, meta: { campaignLink: key, count: n } })
}

/** A partner the organization invited accepted (claimed its partner page) or an organization it referred claimed its own page. */
export async function notifyPartnerJoined(institutionId: string, p: { partnerId: string; name: string; via: 'partner_page' | 'claim' }) {
  await notifyOrg(institutionId, {
    kind: 'partner_joined',
    title: p.via === 'claim' ? `${p.name} claimed its page` : `${p.name} accepted your invitation`,
    body: p.via === 'claim' ? 'An organization you invited now has its own NextChapter page, connected to yours.' : 'Review what they offered to do and confirm the partnership.',
    href: '/partner-hub/partners',
    dedupeKey: `partner_joined:${p.partnerId}:${p.via}`,
    meta: { partnerId: p.partnerId, via: p.via },
  })
}

/**
 * The cost-cap build's notices. Not called since 2026-12-21: the AI budget is internal and its notices email NextChapter's admins
 * (src/lib/ai-spend/org-pool-notify.ts). src/lib/ai-spend/org-feed-hook.ts, unused, still points here. Each links to Admin › Budget and
 * usage (AI_BUDGET_HREF, inside the portal); 100% and later are 'action'. One notice per kind per month (the 80% and 100% marks,
 * a pause) or per day (a downshift, a blocked overage), so a busy day does not fill the feed.
 */
export async function notifyAiBudget(institutionId: string, n: { kind: AiBudgetKind; title: string; body: string; priority?: 'info' | 'action'; data?: Record<string, unknown> }, now = new Date()) {
  const period = typeof n.data?.period === 'string' && /^\d{4}-\d{2}$/.test(n.data.period) ? n.data.period : now.toISOString().slice(0, 7)
  const daily = n.kind === 'ai_downshifted' || n.kind === 'ai_overage_block'
  return notifyOrg(institutionId, {
    kind: n.kind,
    title: n.title,
    body: n.body,
    href: AI_BUDGET_HREF,
    dedupeKey: `${n.kind}:${daily ? now.toISOString().slice(0, 10) : period}`,
    priority: n.priority === 'action' ? 'action' : undefined,
    ...(n.data ? { meta: n.data } : {}),
  })
}

// Hooks for builds landing separately. Call these from them; the kinds are typed in org-feed-kinds.ts.

/** A relocator asked for an introduction (relocator handoffs build). */
export async function notifyRelocatorIntro(institutionId: string, r: { requestId: string; title: string; body: string; href: string }) {
  return notifyOrg(institutionId, { kind: 'relocator_intro', title: r.title, body: r.body, href: r.href, dedupeKey: `relocator_intro:${r.requestId}` })
}

/** A rapid response moved (WARN outreach build). */
export async function notifyRapidResponse(institutionId: string, r: { responseId: string; step: string; title: string; body: string; href?: string }) {
  return notifyOrg(institutionId, { kind: 'rapid_response', title: r.title, body: r.body, href: r.href ?? '/hub/responses', dedupeKey: `rapid_response:${r.responseId}:${r.step}` })
}
