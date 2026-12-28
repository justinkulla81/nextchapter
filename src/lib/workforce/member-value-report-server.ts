import 'server-only'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { captureServerEvent } from '@/lib/posthog/server'
import { orgCallbackOrigin } from '@/lib/org-hosts'
import { hiringPlan, planFor } from '@/lib/employer/hiring-plans'
import { defaultPlanRow, planRows, type PlanRow } from '@/lib/employer/hiring-plan-server'
import { loadMoverMonth } from './edo-reports-data'
import { loadSupply } from './skills-supply'
import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { demandLine, regionDemand } from '@/lib/employer/talent-count'
import { inferFunctionFromTitle } from '@/lib/jobs/infer-job-function'
import { areaLabelFor, companyPostingIds, mayEmail } from './relocation-network-server'
import { dossierLine, previousQuarter, relocatorLine, reportQuarter, valueCta, valueReportOrg, valueTotals, type Quarter, type ValueSection } from './member-value-report'

// The quarterly member value report, database side (rules: member-value-report.ts). It rides in the first employer email of January,
// April, July and October: the Tuesday digest for a member linked to an employer login (market-digest-employers cron), else the plain
// monthly note (mover-report-auto.ts). Each send is logged in MemberValueReportSend, one row per member company and quarter, so a rerun
// never sends twice and the organization's portal lists who got it. Every read is fail-soft.
//
// Data use, once a quarter per paid chamber or economic development organization (none live today; the two with member companies are
// demos, which never send): its member companies (≤200 × ~150 B), each one's job ids for the quarter (≤500 × ~30 B), the board
// counters of those jobs (BoardJobStat, primary key, ~50 B a row), member opens and applications on them in the quarter (≤20,000 × ~30 B
// each), one count of the Dossiers shared with each member (ApplicationFlag grouped by member, ≤200 × ~40 B), its plan rows, last quarter's log rows, the mover-interest rows the monthly report already reads, and for the demand line
// (members under the relocator threshold) the jobs' titles (≤500 × ~60 B) and loadSupply's group (~2.3 MB, held 30 minutes and shared
// with the Talent Hub skills screens). Under 5 MB an organization a quarter: at 50 such organizations, about 0.25 GB a quarter. The portal view reads one quarter's log rows (≤200).

export const VIA_DIGEST = 'digest'
export const VIA_MONTHLY = 'monthly_email'

type OrgRow = { id: string; name: string; programBrandName: string | null; logoUrl: string | null; accentColor: string | null; slug: string; orgType: string; plan: string; isDemo: boolean }
const orgSelect = { id: true, name: true, programBrandName: true, logoUrl: true, accentColor: true, slug: true, orgType: true, plan: true, isDemo: true } as const

type Figures = { jobs: number; views: number; applications: number; boardViewsTotal: number; applyClicksTotal: number; sincePosted: boolean; relocatorPeople: number; demand: string | null; dossiers: number | null }

const quietly = <T,>(fallback: T) => (e: unknown) => {
  console.warn('member value report read failed:', e instanceof Error ? e.message.slice(0, 120) : e)
  return fallback
}

/** One organization's quarter for every member company, read once per run. */
async function orgQuarter(org: OrgRow, q: Quarter): Promise<Map<string, Figures>> {
  const out = new Map<string, Figures>()
  const companies = await prisma.memberCompany
    .findMany({ where: { institutionId: org.id }, take: 200, orderBy: { name: 'asc' }, select: { id: true, name: true, employerProfileId: true } })
    .catch(quietly([] as { id: string; name: string; employerProfileId: string | null }[]))
  if (!companies.length) return out
  // Jobs on the board in the quarter: posted in it, or in the two months before (a posting stays up about 60 days).
  const window = { from: new Date(q.from.getTime() - 60 * 86_400_000), to: q.to }
  const idsBy = new Map<string, string[]>()
  for (const c of companies) idsBy.set(c.id, await companyPostingIds(org.id, c, window).catch(() => []))
  const all = [...new Set([...idsBy.values()].flat())]
  const between = { gte: q.from, lt: q.to }
  const prev = previousQuarter(q)
  const [stats, opens, apps, before, movers, shared] = await Promise.all([
    all.length ? prisma.boardJobStat.findMany({ where: { postingId: { in: all } }, take: all.length, select: { postingId: true, views: true, applyClicks: true } }).catch(quietly([] as { postingId: string; views: number; applyClicks: number }[])) : [],
    all.length ? prisma.jobClickEvent.findMany({ where: { source: 'job_board', sourceId: { in: all }, createdAt: between }, take: 20_000, select: { sourceId: true } }).catch(quietly([] as { sourceId: string }[])) : [],
    all.length ? prisma.nativeJobApplication.findMany({ where: { postingId: { in: all }, createdAt: between }, take: 20_000, select: { postingId: true } }).catch(quietly([] as { postingId: string }[])) : [],
    prisma.memberValueReportSend
      .findMany({ where: { institutionId: org.id, quarter: prev.key }, take: 200, select: { memberCompanyId: true, boardViewsTotal: true, applyClicksTotal: true } })
      .catch(quietly([] as { memberCompanyId: string; boardViewsTotal: number; applyClicksTotal: number }[])),
    loadMoverMonth(org.id, q).catch(() => []),
    // Dossiers shared with each member in the quarter: Get noticed flags the person said yes to (one count row per member).
    prisma.applicationFlag
      .groupBy({ by: ['memberCompanyId'], where: { institutionId: org.id, consentAt: between }, _count: { _all: true } })
      .then((rows) => new Map(rows.map((r) => [r.memberCompanyId, r._count._all])))
      .catch(quietly(null as Map<string, number> | null)),
  ])
  const statOf = new Map(stats.map((s) => [s.postingId, s]))
  // The region's demand for each member under the relocator threshold (the Free plan's wording): its jobs' fields against the
  // organization's group, from loadSupply (held 30 minutes, the Talent Hub skills screens' read) and the jobs' titles (narrow rows).
  const needDemand = companies.some((c) => ((movers.find((m) => m.memberCompanyId === c.id)?.people.value ?? 0) < REPORT_MIN_CELL))
  const [group, titles] = needDemand
    ? await Promise.all([
        loadSupply(org.id).catch(() => null),
        all.length ? prisma.exclusiveJobPosting.findMany({ where: { id: { in: all } }, take: all.length, select: { id: true, title: true } }).catch(quietly([] as { id: string; title: string }[])) : Promise.resolve([] as { id: string; title: string }[]),
      ])
    : [null, [] as { id: string; title: string }[]]
  const fieldOf = new Map(titles.map((t) => [t.id, inferFunctionFromTitle(t.title)]))
  const people = group?.map((p) => ({ field: p.target || p.function || null, landed: p.landed })) ?? null
  const areaLabel = needDemand ? await areaLabelFor(org.id).catch(() => 'the region') : 'the region'
  const baseline = new Map(before.map((b) => [b.memberCompanyId, b]))
  for (const c of companies) {
    const mine = new Set(idsBy.get(c.id) ?? [])
    let boardViewsTotal = 0
    let applyClicksTotal = 0
    for (const id of mine) {
      const s = statOf.get(id)
      if (s) { boardViewsTotal += s.views; applyClicksTotal += s.applyClicks }
    }
    const b = baseline.get(c.id)
    // The board's counters run from when a job was posted; last quarter's logged totals turn them into this quarter's figures.
    const boardViews = Math.max(0, boardViewsTotal - (b?.boardViewsTotal ?? 0))
    const applyClicks = Math.max(0, applyClicksTotal - (b?.applyClicksTotal ?? 0))
    const row = movers.find((m) => m.memberCompanyId === c.id)
    out.set(c.id, {
      jobs: mine.size,
      views: boardViews + opens.filter((o) => mine.has(o.sourceId)).length,
      applications: applyClicks + apps.filter((a) => mine.has(a.postingId)).length,
      boardViewsTotal,
      applyClicksTotal,
      sincePosted: !b,
      // The withheld count (under 10) is stored as 0: the log never keeps a small count.
      relocatorPeople: row?.people.value ?? 0,
      demand: people && (row?.people.value ?? 0) < REPORT_MIN_CELL
        ? (() => {
            const fields = [...new Set([...mine].map((id) => fieldOf.get(id)).filter((x): x is string => !!x))]
            return demandLine(regionDemand(people, fields), areaLabel, fields.length > 0)
          })()
        : null,
      dossiers: shared ? (shared.get(c.id) ?? 0) : null,
    })
  }
  return out
}

/** A reader the steps of one cron run share, so each organization's quarter, plans and area are read once. */
export function valueReportReader(now = new Date()) {
  const q = reportQuarter(now)
  const figures = new Map<string, Promise<Map<string, Figures>>>()
  const plans = new Map<string, Promise<Map<string, PlanRow>>>()
  const areas = new Map<string, Promise<string>>()
  const once = <T,>(m: Map<string, Promise<T>>, k: string, f: () => Promise<T>) => {
    if (!m.has(k)) m.set(k, f())
    return m.get(k)!
  }
  return {
    quarter: q,
    figures: (org: OrgRow) => once(figures, org.id, () => orgQuarter(org, q)),
    plans: (orgId: string) => once(plans, orgId, () => planRows(orgId).catch(() => new Map<string, PlanRow>())),
    area: (orgId: string) => once(areas, orgId, () => areaLabelFor(orgId).catch(() => 'the region')),
  }
}
export type ValueReportReader = ReturnType<typeof valueReportReader>

/** Build one member company's section, or null when its organization is not a paid regional one or it is not a chamber member. */
export async function valueSectionFor(c: { id: string; name: string; institution: OrgRow }, reader: ValueReportReader): Promise<ValueSection | null> {
  const org = c.institution
  if (!valueReportOrg(org)) return null
  const plan = (await reader.plans(org.id)).get(c.id) ?? defaultPlanRow(c.id, org.isDemo)
  // Not in non-member employer emails: a company on the list that is not a member gets no member report.
  if (!plan.chamberMember) return null
  const f = (await reader.figures(org)).get(c.id)
  if (!f) return null
  return buildSection(org, c.id, c.name, f, plan, await reader.area(org.id), reader.quarter)
}

function buildSection(org: OrgRow, memberCompanyId: string, companyName: string, f: Figures, plan: Pick<PlanRow, 'plan'>, areaLabel: string, q: Quarter): ValueSection {
  const orgName = org.programBrandName ?? org.name
  const upgradeLabel = hiringPlan(planFor('shared_people')).label
  const cta = valueCta({ jobs: f.jobs, freePlan: plan.plan === 'FREE', upgradeLabel })
  const portal = `${orgCallbackOrigin('workforce')}/i/${org.slug}/employer`
  return {
    memberCompanyId,
    institutionId: org.id,
    orgName,
    orgLogoUrl: org.logoUrl,
    orgAccent: org.accentColor,
    areaLabel,
    quarterKey: q.key,
    quarterLabel: q.label,
    companyName,
    jobs: f.jobs,
    views: f.views,
    applications: f.applications,
    relocators: relocatorLine(f.relocatorPeople, areaLabel, orgName, f.demand),
    dossiers: dossierLine(f.dossiers),
    relocatorPeople: f.relocatorPeople,
    sincePosted: f.sincePosted,
    boardViewsTotal: f.boardViewsTotal,
    applyClicksTotal: f.applyClicksTotal,
    cta: { ...cta, href: `${portal}/${cta.kind === 'upgrade' ? 'plan' : 'page'}` },
  }
}

/** Which of these companies already got the quarter's report. */
async function sentFor(ids: string[], quarter: string): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const rows = await prisma.memberValueReportSend
    .findMany({ where: { memberCompanyId: { in: ids }, quarter }, take: 1000, select: { memberCompanyId: true } })
    .catch(quietly([] as { memberCompanyId: string }[]))
  return new Set(rows.map((r) => r.memberCompanyId))
}

/**
 * The sections for one employer's digest: each member company linked to its login, in a paid regional organization, a member, not yet
 * sent this quarter. The caller asks only on `isValueReportDay`. The login's address must pass the mailing rules (never a risky or
 * suppressed address); it is looked up only when there is a section to send.
 */
export async function valueSectionsForEmployer(employer: { id: string; userId: string }, reader: ValueReportReader): Promise<ValueSection[]> {
  const employerProfileId = employer.id
  const companies = await prisma.memberCompany
    .findMany({ where: { employerProfileId, institution: { isDemo: false, plan: { not: 'FREE' }, orgType: { in: ['ECONOMIC_DEVELOPMENT', 'CHAMBER'] } } }, take: 20, select: { id: true, name: true, institution: { select: orgSelect } } })
    .catch(quietly([] as { id: string; name: string; institution: OrgRow }[]))
  if (!companies.length) return []
  const to = await loginEmail(employer.userId)
  if (!to) return []
  if (!(await mayEmail(to).catch(() => ({ ok: false as const })))?.ok) return []
  const done = await sentFor(companies.map((c) => c.id), reader.quarter.key)
  const out: ValueSection[] = []
  for (const c of companies) {
    if (done.has(c.id)) continue
    const s = await valueSectionFor(c, reader)
    if (s) out.push(s)
  }
  return out
}

async function loginEmail(userId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient().auth.admin.getUserById(userId)
    return data.user?.email?.toLowerCase() ?? null
  } catch {
    return null
  }
}

/** The sections for the plain monthly note, keyed by member company id, for companies the digest did not reach. */
export async function valueSectionForCompany(c: { id: string; name: string; institutionId: string }, reader: ValueReportReader): Promise<ValueSection | null> {
  if ((await sentFor([c.id], reader.quarter.key)).has(c.id)) return null
  const org = await prisma.institution.findUnique({ where: { id: c.institutionId }, select: orgSelect }).catch(() => null)
  return org ? valueSectionFor({ id: c.id, name: c.name, institution: org }, reader) : null
}

/** Log the sections an email carried, and tell PostHog. */
export async function markValueSectionsSent(sections: ValueSection[], sentTo: string, via: typeof VIA_DIGEST | typeof VIA_MONTHLY): Promise<void> {
  if (!sections.length) return
  await prisma.memberValueReportSend
    .createMany({
      data: sections.map((s) => ({
        institutionId: s.institutionId, memberCompanyId: s.memberCompanyId, quarter: s.quarterKey, sentTo, via,
        jobs: s.jobs, views: s.views, applications: s.applications, relocatorPeople: s.relocatorPeople, boardViewsTotal: s.boardViewsTotal, applyClicksTotal: s.applyClicksTotal,
      })),
      skipDuplicates: true,
    })
    .catch(quietly(null))
  for (const s of sections) captureServerEvent('cron', 'member_value_report_sent', { orgId: s.institutionId, memberCompanyId: s.memberCompanyId, quarter: s.quarterKey, via, ctaKind: s.cta.kind })
}

// ── The organization's portal view ──────────────────────────────────────

export interface ValueReportSummary {
  quarter: { key: string; label: string }
  rows: { memberCompanyId: string; companyName: string; sentAt: Date; via: string; jobs: number; views: number; applications: number; relocators: string }[]
  totals: ReturnType<typeof valueTotals>
  /** Paid chamber or economic development organization (the report goes out); false shows why not. */
  eligible: boolean
  /** The demo shows a sample for one fictional member; nothing is read or saved. */
  sample: ValueSection | null
}

/** The latest quarter's report for the portal: who got it and the totals. One read of ≤200 log rows and their company names. */
export async function valueReportSummary(institutionId: string, now = new Date()): Promise<ValueReportSummary> {
  const org = await prisma.institution.findUnique({ where: { id: institutionId }, select: orgSelect }).catch(() => null)
  const q = reportQuarter(now)
  const eligible = !!org && valueReportOrg({ ...org, isDemo: false })
  if (org?.isDemo) {
    const s = sampleSection(org, await areaLabelFor(org.id).catch(() => 'the region'), q)
    const row = { memberCompanyId: s.memberCompanyId, companyName: s.companyName, sentAt: now, via: VIA_DIGEST, jobs: s.jobs, views: s.views, applications: s.applications, relocators: s.relocators.counted ? s.relocatorPeople.toLocaleString('en-US') : 'Fewer than 10' }
    return { quarter: q, rows: [row], totals: valueTotals([s]), eligible: true, sample: s }
  }
  // The latest quarter with any sends, else the one the next report will cover.
  const latest = await prisma.memberValueReportSend.findFirst({ where: { institutionId }, orderBy: { sentAt: 'desc' }, select: { quarter: true } }).catch(() => null)
  const key = latest?.quarter ?? q.key
  const label = key === q.key ? q.label : quarterLabelOf(key)
  const logs = await prisma.memberValueReportSend
    .findMany({ where: { institutionId, quarter: key }, take: 200, orderBy: { sentAt: 'asc' }, select: { memberCompanyId: true, sentAt: true, via: true, jobs: true, views: true, applications: true, relocatorPeople: true } })
    .catch(quietly([] as { memberCompanyId: string; sentAt: Date; via: string; jobs: number; views: number; applications: number; relocatorPeople: number }[]))
  const names = logs.length
    ? new Map((await prisma.memberCompany.findMany({ where: { id: { in: logs.map((l) => l.memberCompanyId) } }, take: 200, select: { id: true, name: true } }).catch(() => [])).map((c) => [c.id, c.name]))
    : new Map<string, string>()
  return {
    quarter: { key, label },
    rows: logs.map((l) => ({
      memberCompanyId: l.memberCompanyId, companyName: names.get(l.memberCompanyId) ?? 'A member company', sentAt: l.sentAt, via: l.via,
      jobs: l.jobs, views: l.views, applications: l.applications, relocators: l.relocatorPeople >= 10 ? l.relocatorPeople.toLocaleString('en-US') : 'Fewer than 10',
    })),
    totals: valueTotals(logs),
    eligible,
    sample: null,
  }
}

function quarterLabelOf(key: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(key)
  if (!m) return key
  const months = ['January to March', 'April to June', 'July to September', 'October to December']
  return `${months[Number(m[2]) - 1]} ${m[1]}`
}

/** The demo's sample: one fictional member, made-up figures, nothing read from or written to the log. */
export function sampleSection(org: Pick<OrgRow, 'id' | 'name' | 'programBrandName' | 'logoUrl' | 'accentColor' | 'slug'>, areaLabel: string, q: Quarter): ValueSection {
  return buildSection(
    { ...org, orgType: 'ECONOMIC_DEVELOPMENT', plan: 'PAID', isDemo: true },
    'sample-riverbend-health',
    'Riverbend Health (sample)',
    { jobs: 14, views: 1_286, applications: 97, boardViewsTotal: 0, applyClicksTotal: 0, sincePosted: false, relocatorPeople: 23, demand: null, dossiers: 12 },
    { plan: 'FREE' },
    areaLabel,
    q,
  )
}
