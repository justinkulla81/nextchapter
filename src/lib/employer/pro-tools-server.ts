import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { orgAppUrl } from '@/lib/org-hosts'
import { EMPLOYER_TAG } from '@/lib/higher-ed/employers'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { classifyTitleRung, seniorityGroupLabel, seniorityGroupOf } from '@/lib/jobs/job-seniority'
import { comparePay, MIN_STATE_SAMPLE, statesFromLocation, type PayVsMarket } from '@/lib/pay/market-pay'
import { feedTag, MAX_FEEDS } from '@/lib/workforce/job-feeds'
import { fetchBoard, syncFeed } from '@/lib/workforce/job-feeds-sync'
import { listNewcomerItems } from '@/lib/newcomers/store'
import type { NewcomerItem } from '@/lib/newcomers/core'
import { fileOwnerRequest } from './hiring-plan-server'
import { employerJobs } from './applicant-tracker-server'
import { cleanBrandColor, pickBenchmark, readContactLocations, type Benchmark } from './pro-tools-rules'
import { jobSystemStatus, type CareerSystem, type JobSystem } from './career-system'
import type { CareersJob, Competitor, RoleGroupMarket, RolePay } from './pro-tools-types'

// Hiring Pro tools for a member company (owner, 2026-12-21; plan gates in hiring-plans.ts, pure parts in pro-tools-rules.ts):
//   careers page    its logo, colour and intro on the organization's site (/i/<slug>/members/<memberCompanyId>) with its open jobs
//   job system      its own careers link: Greenhouse, Lever and Ashby come in through the organization's connected-board feed (the
//                   jobs wait for review like every feed job); every board system is also added to DiscoveredBoard (ON CONFLICT DO
//                   NOTHING), so the national board readers and the coverage tracker pick it up; any other site goes to NextChapter
//                   as a to-do to read with the career-site reader (scripts/jobsreport/career_site.py)
//   locations       its sites, and which site each colleague works at
//   pay and market  each of its roles against the posted-pay benchmark, and the companies hiring the same roles in its state
//   new hires       the organization's published newcomer incentives (NewcomerResource) to hand a hire who is moving here
// Settings are new columns on EmployerPlanSetting (prisma/manual/2026-12-22-employer-pro-tools.sql), read with raw SQL, fail-soft.
//
// Data use, per portal view or careers page render: one settings row; at most 25 of the company's own postings (narrow columns,
// ~300 B); PayBenchmark rows for those roles (a few dozen, ~100 B); "who else is hiring" grouped in the database to 8 rows per role
// group (at most 3 groups), held 6 hours per instance; the careers page held 10 minutes per instance (at most 50 narrow rows).
// Tens of views a day: well under 0.01 GB a day.

export interface ProSettings {
  ready: boolean
  brandColor: string | null
  careersIntro: string | null
  careersPublished: boolean
  careersUrl: string | null
  jobSystem: JobSystem | null
  jobBoardId: string | null
  groupJobFeedId: string | null
  locations: string[]
  contactLocations: Record<string, string>
}

const EMPTY: ProSettings = { ready: false, brandColor: null, careersIntro: null, careersPublished: false, careersUrl: null, jobSystem: null, jobBoardId: null, groupJobFeedId: null, locations: [], contactLocations: {} }
const SYSTEMS = new Set<JobSystem>(['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workday', 'other'])

type RawSettings = Omit<ProSettings, 'ready' | 'jobSystem' | 'contactLocations'> & { jobSystem: string | null; contactLocations: unknown }

export async function proSettings(memberCompanyId: string): Promise<ProSettings> {
  try {
    const rows = await prisma.$queryRaw<RawSettings[]>`
      SELECT "brandColor", "careersIntro", "careersPublished", "careersUrl", "jobSystem", "jobBoardId", "groupJobFeedId", "locations", "contactLocations"
      FROM "EmployerPlanSetting" WHERE "memberCompanyId" = ${memberCompanyId} LIMIT 1`
    const r = rows[0]
    if (!r) return { ...EMPTY, ready: true }
    const locations = r.locations ?? []
    return {
      ready: true,
      brandColor: cleanBrandColor(r.brandColor),
      careersIntro: r.careersIntro,
      careersPublished: r.careersPublished === true,
      careersUrl: r.careersUrl,
      jobSystem: r.jobSystem && SYSTEMS.has(r.jobSystem as JobSystem) ? (r.jobSystem as JobSystem) : null,
      jobBoardId: r.jobBoardId,
      groupJobFeedId: r.groupJobFeedId,
      locations,
      contactLocations: readContactLocations(r.contactLocations, locations),
    }
  } catch {
    return EMPTY
  }
}

export const PRO_NOT_ON = 'Hiring Pro tools are being switched on for your organization. Nothing was saved; try again in a few minutes.'

async function save(institutionId: string, memberCompanyId: string, set: Prisma.Sql, by: string): Promise<{ ok: true } | { error: string }> {
  try {
    // A company with no row yet gets one on Free with the defaults; then the columns are set on it.
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "EmployerPlanSetting" ("memberCompanyId", "institutionId", "setBy", "updatedAt")
      VALUES (${memberCompanyId}, ${institutionId}, ${by}, now()) ON CONFLICT ("memberCompanyId") DO NOTHING`)
    await prisma.$executeRaw(Prisma.sql`UPDATE "EmployerPlanSetting" SET ${set}, "updatedAt" = now() WHERE "memberCompanyId" = ${memberCompanyId}`)
    return { ok: true }
  } catch (e) {
    console.error('[employer-pro] save failed', memberCompanyId, e)
    return { error: PRO_NOT_ON }
  }
}

export function saveCareersPage(args: { institutionId: string; memberCompanyId: string; brandColor: string | null; intro: string | null; published: boolean; by: string }) {
  return save(args.institutionId, args.memberCompanyId, Prisma.sql`"brandColor" = ${args.brandColor}, "careersIntro" = ${args.intro}, "careersPublished" = ${args.published}`, args.by)
}

export function saveLocations(args: { institutionId: string; memberCompanyId: string; locations: string[]; contactLocations: Record<string, string>; by: string }) {
  return save(
    args.institutionId,
    args.memberCompanyId,
    Prisma.sql`"locations" = ${args.locations}::text[], "contactLocations" = ${JSON.stringify(args.contactLocations)}::jsonb`,
    args.by,
  )
}

// ── The company's job system ────────────────────────────────────────────────

export type ConnectResult = { ok: true; message: string } | { error: string }

export async function connectJobSystem(args: {
  institutionId: string
  orgName: string
  orgSlug: string
  company: { id: string; name: string; city: string | null }
  sys: CareerSystem
  by: string
}): Promise<ConnectResult> {
  const { sys, company } = args
  let groupJobFeedId: string | null = null
  let message: string
  if (sys.kind === 'feed') {
    const existing = await prisma.groupJobFeed.findUnique({
      where: { institutionId_provider_token: { institutionId: args.institutionId, provider: sys.provider, token: sys.token } },
      select: { id: true },
    })
    if (existing) {
      groupJobFeedId = existing.id
      message = `${args.orgName} already reads this board daily. Its jobs come in for review.`
    } else {
      if ((await prisma.groupJobFeed.count({ where: { institutionId: args.institutionId } })) >= MAX_FEEDS) {
        return { error: `${args.orgName} reads ${MAX_FEEDS} job boards already, the most it can. Ask them to disconnect one, or paste the link again later.` }
      }
      if (!(await fetchBoard(sys.provider, sys.token))) return { error: 'We could not read that board. Check the link: it should look like boards.greenhouse.io/acme.' }
      const feed = await prisma.groupJobFeed.create({
        data: { institutionId: args.institutionId, provider: sys.provider, token: sys.token, companyName: company.name, locationFilter: company.city, includeRemote: true, createdBy: args.by },
        select: { id: true },
      })
      groupJobFeedId = feed.id
      const r = await syncFeed(feed.id)
      message = r.ok
        ? `Connected. ${r.matched} job${r.matched === 1 ? '' : 's'} near ${company.city ?? 'you'} on your board; ${r.added} came in for ${args.orgName}’s review. It refreshes daily.`
        : `Connected, but the first read failed: ${r.error} It tries again daily.`
    }
  } else if (sys.kind === 'board') {
    message = `Connected. Your ${sys.system === 'workday' ? 'Workday' : 'SmartRecruiters'} jobs come in with the next daily read of job systems.`
  } else {
    const title = `Careers site to read: ${company.name} (${args.orgName})`
    const notes = [
      `${company.name}, a Hiring Pro member company of ${args.orgName}, gave its careers site: ${sys.url}`,
      'It is not a job system we read automatically. Read it with the career-site reader (scripts/jobsreport/career_site.py) and add the jobs, or find the job system behind its Apply links.',
      `Asked by ${args.by}. The company's portal: ${orgAppUrl(args.orgSlug, 'workforce', '/employer/careers')}`,
    ].join('\n')
    await fileOwnerRequest({ title, notes, label: 'Careers site to read', sourceRef: `employer-careers:${company.id}:${sys.host}` })
    message = `Saved. NextChapter reads ${sys.host} and tells you when your jobs are in.`
  }
  if (sys.kind !== 'other') {
    await prisma.discoveredBoard
      .createMany({ data: [{ id: sys.boardId, system: sys.system, key: sys.kind === 'feed' ? sys.boardId.slice(sys.system.length + 1) : sys.key, employer: company.name, foundIn: 'employer-portal' }], skipDuplicates: true })
      .catch((e) => console.error('[employer-pro] board add failed', sys.boardId, e))
  }
  const saved = await save(
    args.institutionId,
    company.id,
    Prisma.sql`"careersUrl" = ${sys.url}, "jobSystem" = ${sys.system}, "jobBoardId" = ${sys.kind === 'other' ? null : sys.boardId}, "groupJobFeedId" = ${groupJobFeedId}`,
    args.by,
  )
  if ('error' in saved) return saved
  return { ok: true, message }
}

/** What the company sees for its job system. */
export async function jobSystemState(s: ProSettings): Promise<string> {
  if (!s.jobSystem) return jobSystemStatus(null, null, null, null)
  const [board, feed] = await Promise.all([
    s.jobBoardId ? prisma.discoveredBoard.findUnique({ where: { id: s.jobBoardId }, select: { status: true } }).catch(() => null) : null,
    s.groupJobFeedId ? prisma.groupJobFeed.findUnique({ where: { id: s.groupJobFeedId }, select: { lastSeen: true, lastError: true, lastSyncedAt: true } }).catch(() => null) : null,
  ])
  return jobSystemStatus(s.jobSystem, board?.status ?? null, feed?.lastError ?? null, feed?.lastSyncedAt ? feed.lastSeen : null)
}

// ── Pay and who else is hiring ──────────────────────────────────────────────

const MAX_ROLES = 25
const MAX_GROUPS = 3

/** Who else has open roles in the same function and level in the state, grouped in the database. Held 6 hours per instance. */
const competitorsFor = memoTtl(6 * 3_600_000, (fn: string, group: string, state: string) => `${fn}|${group}|${state}`, async (fn: string, group: string, state: string): Promise<Competitor[]> => {
  try {
    const rows = await prisma.$queryRaw<{ companyName: string; open: bigint; payMid: number | null }[]>`
      SELECT "companyName", count(*)::bigint AS open, percentile_disc(0.5) WITHIN GROUP (ORDER BY "payAnnualMid") AS "payMid"
      FROM "CompanyJobOpening"
      WHERE "function" = ${fn} AND "seniorityGroup" = ${group} AND "closedAt" IS NULL AND "states" @> ARRAY[${state}]::text[]
      GROUP BY "companyName" ORDER BY count(*) DESC LIMIT 9`
    return rows.map((r) => ({ companyName: r.companyName, open: Number(r.open), payMid: r.payMid }))
  } catch (e) {
    console.error('[employer-pro] competitors failed', fn, group, state, e)
    return []
  }
})

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

export async function payAndMarket(args: { institutionId: string; employerProfileId: string; companyName: string; fallbackState: string | null }): Promise<{ roles: RolePay[]; markets: RoleGroupMarket[] }> {
  const jobs = (await employerJobs(args.institutionId, args.employerProfileId)).slice(0, MAX_ROLES)
  if (!jobs.length) return { roles: [], markets: [] }
  const rows = await prisma.exclusiveJobPosting.findMany({
    where: { id: { in: jobs.map((j) => j.id) } },
    select: { id: true, title: true, location: true, level: true, locationState: true, salaryMin: true, salaryMax: true, marketPayLow: true, marketPayMid: true, marketPayHigh: true, marketPaySample: true, payVsMarket: true },
    take: MAX_ROLES,
  })
  const shaped = rows.map((r) => {
    const fn = inferFunctionFromTitle(r.title)
    const group = seniorityGroupOf(r.level) ?? seniorityGroupOf(classifyTitleRung(r.title).rung)
    const state = r.locationState ?? statesFromLocation(r.location).states[0] ?? args.fallbackState
    return { r, fn, group, state }
  })
  const fns = [...new Set(shaped.map((x) => x.fn).filter((x): x is string => !!x))]
  const groups = [...new Set(shaped.map((x) => x.group).filter((x): x is NonNullable<typeof x> => !!x))] as string[]
  const geos = [...new Set(['US', ...shaped.map((x) => x.state).filter((x): x is string => !!x)])]
  const bench: Benchmark[] =
    fns.length && groups.length
      ? await prisma.payBenchmark.findMany({ where: { fn: { in: fns }, seniorityGroup: { in: groups }, geo: { in: geos } }, select: { fn: true, seniorityGroup: true, geo: true, p25: true, p50: true, p75: true, sampleSize: true }, take: 500 })
      : []
  const roles: RolePay[] = shaped.map(({ r, fn, group, state }) => {
    const b = fn && group ? pickBenchmark(bench, fn, group, state, MIN_STATE_SAMPLE) : null
    // The posting's own stored benchmark first (computed when it was posted); the table's otherwise.
    const market = r.marketPayMid && r.marketPayLow && r.marketPayHigh
      ? { p25: r.marketPayLow, p50: r.marketPayMid, p75: r.marketPayHigh, geo: b?.geo ?? 'US', sample: r.marketPaySample ?? b?.sampleSize ?? 0 }
      : b
        ? { p25: b.p25, p50: b.p50, p75: b.p75, geo: b.geo, sample: b.sampleSize }
        : null
    const posted = r.salaryMin || r.salaryMax ? { low: r.salaryMin, high: r.salaryMax } : null
    const mid = posted ? ((posted.low ?? posted.high!) + (posted.high ?? posted.low!)) / 2 : null
    const verdict = (r.payVsMarket as PayVsMarket | null) ?? (mid && market ? (comparePay(mid, market.p50)?.verdict ?? null) : null)
    return { postingId: r.id, title: r.title, fn, group, groupLabel: seniorityGroupLabel(group), state, posted, market, verdict }
  })
  // The company's most common role groups, each with the companies hiring the same kind of role in its state.
  const count = new Map<string, { fn: string; group: string; state: string; n: number }>()
  for (const x of shaped) {
    if (!x.fn || !x.group || !x.state) continue
    const k = `${x.fn}|${x.group}|${x.state}`
    count.set(k, { fn: x.fn, group: x.group, state: x.state, n: (count.get(k)?.n ?? 0) + 1 })
  }
  const top = [...count.values()].sort((a, b) => b.n - a.n).slice(0, MAX_GROUPS)
  const self = normal(args.companyName)
  const markets = await Promise.all(
    top.map(async (t) => ({
      fn: t.fn,
      group: t.group,
      groupLabel: seniorityGroupLabel(t.group),
      state: t.state,
      competitors: (await competitorsFor(t.fn, t.group, t.state)).filter((c) => normal(c.companyName) !== self).slice(0, 8),
    })),
  )
  return { roles, markets }
}

// ── New hires moving here ───────────────────────────────────────────────────

export async function newHireIncentives(institutionId: string): Promise<{ items: NewcomerItem[]; ready: boolean }> {
  try {
    const r = await listNewcomerItems(institutionId, { activeOnly: true })
    return { items: r.items.filter((i) => i.kind === 'incentive'), ready: r.ready }
  } catch {
    return { items: [], ready: false }
  }
}

// ── The careers page on the organization's site ─────────────────────────────

export interface CareersPage {
  company: { id: string; name: string; industry: string | null; city: string | null; state: string | null; logoUrl: string | null; about: string | null; website: string | null }
  settings: ProSettings
  jobs: CareersJob[]
}

/** One company's careers page data; null when the company is not this organization's. Held 10 minutes per instance. */
export const careersPage = memoTtl(10 * 60_000, (institutionId: string, memberCompanyId: string) => `${institutionId}|${memberCompanyId}`, async (institutionId: string, memberCompanyId: string): Promise<CareersPage | null> => {
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(memberCompanyId)) return null
  const c = await prisma.memberCompany.findFirst({
    where: { id: memberCompanyId, institutionId },
    select: { id: true, name: true, industry: true, city: true, state: true, employerProfileId: true, employerProfile: { select: { logoUrl: true, companyWebsite: true } } },
  })
  if (!c) return null
  const [settings, profile] = await Promise.all([
    proSettings(c.id),
    prisma.$queryRaw<{ logoUrl: string | null; about: string | null }[]>`
      SELECT "logoUrl", "about" FROM "MemberCompanyProfile" WHERE "memberCompanyId" = ${c.id} AND "published" LIMIT 1`.catch(() => []),
  ])
  const tags = [c.employerProfileId ? `${EMPLOYER_TAG}${c.employerProfileId}` : null, settings.groupJobFeedId ? feedTag(settings.groupJobFeedId) : null].filter((x): x is string => !!x)
  const now = new Date()
  const rows = tags.length
    ? await prisma.exclusiveJobPosting.findMany({
        where: {
          addedBy: { in: tags },
          archivedAt: null,
          status: 'approved',
          AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, { OR: [{ institutionScopeId: institutionId }, { postedThroughInstitutionId: institutionId }] }],
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, title: true, location: true, url: true, addedBy: true, institutionScopeId: true },
      })
    : []
  const feed = settings.groupJobFeedId ? feedTag(settings.groupJobFeedId) : null
  // A public job has its own page. A job the company's job system brought in links to the company's own listing. A job the
  // company posted for the organization's people only is not shown on a public page.
  const jobs: CareersJob[] = rows.flatMap((r): CareersJob[] =>
    !r.institutionScopeId ? [{ id: r.id, title: r.title, location: r.location, href: `/jobs/${r.id}`, external: false }] : r.addedBy === feed && /^https:\/\//.test(r.url) ? [{ id: r.id, title: r.title, location: r.location, href: r.url, external: true }] : [],
  )
  return {
    company: { id: c.id, name: c.name, industry: c.industry, city: c.city, state: c.state, logoUrl: profile[0]?.logoUrl ?? c.employerProfile?.logoUrl ?? null, about: profile[0]?.about ?? null, website: c.employerProfile?.companyWebsite ?? null },
    settings,
    jobs,
  }
})
