import 'server-only'
import type { CompanySizeBand } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { OutplacementScoreInput } from '@/lib/crm/outplacement-score'
import { COMPANY_SIZE_TIERS } from '@/lib/market/company-size-tiers'
import { normalizeOrgName } from '@/lib/text/org-name-match'

// Gathers what scoreOutplacementLead needs for each open outplacement lead, by its organization: the layoff notices promoted into
// it, the employer's size (company record, size cache, curated list) and hiring profile, how many open outplacement leads share
// its company, the last 120 days of layoff headlines about it, and its local workforce board (fit, best live initiative, who backs
// one, open RFPs, other layoffs there in 90 days, local worry about AI). Narrow columns only; one query each, once a night from
// recomputeCrmScores. Rows a run (2026-12-04): ~2.7k notices, ~2.7k companies, a few hundred headlines, ~560 boards (each with a
// few aggregates over ~1k initiatives, ~100 bids, ~5k notices and ~1.3k area signals). About 2 MB.

export type OutplacementLeadData = Omit<OutplacementScoreInput, 'quality' | 'nextStepDueAt' | 'committedFollowUpAt' | 'warmPath' | 'contactCount' | 'now'>

const DAY = 86_400_000
const LEADER = '(mayor|governor|city of|county executive|county commission|board of supervisors|city council)'

export async function loadOutplacementInputs(leads: { orgId: string; companyId: string | null }[], now: Date): Promise<Map<string, OutplacementLeadData>> {
  const out = new Map<string, OutplacementLeadData>()
  if (leads.length === 0) return out
  const orgIds = [...new Set(leads.map((l) => l.orgId))]

  const notices = await prisma.$queryRaw<{
    orgId: string; state: string | null; employees: number | null; at: Date | null; boardId: string | null; collar: string | null
    provider: string | null; note: string | null; key: string; companyId: string | null
  }[]>`
    select "promotedOrgId" as "orgId", state, employees, coalesce("effectiveDate", "noticeDate") as at, "workforceBoardId" as "boardId",
      "workCollar" as collar, "outplacementProvider" as provider, "outplacementNote" as note, "normalizedEmployer" as key, "companyId"
    from "WarnNotice" where "promotedOrgId" = any(${orgIds}::text[]) and "dismissedAt" is null`
  const byOrg = new Map<string, typeof notices>()
  for (const x of notices) byOrg.set(x.orgId, [...(byOrg.get(x.orgId) ?? []), x])

  // Size: the company record, else the shared size cache (company-size.ts), else the curated list of well-known employers.
  const companyIds = [...new Set([...leads.map((l) => l.companyId), ...notices.map((x) => x.companyId)].filter((x): x is string => !!x))]
  const companies = companyIds.length ? await prisma.$queryRaw<{ id: string; band: CompanySizeBand | null; opened: number | null; states: number | null }[]>`
    select c.id, coalesce(c."sizeBand", l."sizeBand") as band, h."opened12mo" as opened, cardinality(h.states) as states
    from "Company" c left join "CompanyHiringProfile" h on h."companyId" = c.id
      left join "CompanySizeLookup" l on l."companyNameNormalized" = c."canonicalNameNormalized"
    where c.id = any(${companyIds}::text[])` : []
  const company = new Map(companies.map((c) => [c.id, c]))
  const curated = new Map(COMPANY_SIZE_TIERS.map((t) => [normalizeOrgName(t.name), t.sizeBand]))
  // Open outplacement leads per company: more than one is the same buyer more than once.
  const leadsPerCompany = new Map<string, number>()
  for (const l of leads) if (l.companyId) leadsPerCompany.set(l.companyId, (leadsPerCompany.get(l.companyId) ?? 0) + 1)

  const keys = [...new Set(notices.map((x) => x.key))]
  const since = new Date(now.getTime() - 120 * DAY)
  const news = keys.length ? await prisma.$queryRaw<{ key: string; headline: string; publisher: string | null }[]>`
    select "companyKey" as key, headline, publisher from "LayoffNewsMention"
    where "companyKey" = any(${keys}::text[]) and coalesce("publishedAt", "createdAt") >= ${since}` : []
  const newsBy = new Map<string, { headline: string; publisher: string | null }[]>()
  for (const h of news) newsBy.set(h.key, [...(newsBy.get(h.key) ?? []), { headline: h.headline, publisher: h.publisher }])

  const boardIds = [...new Set(notices.map((x) => x.boardId).filter((x): x is string => !!x))]
  const d90 = new Date(now.getTime() - 90 * DAY)
  const boards = boardIds.length ? await prisma.$queryRaw<{
    id: string; name: string; state: string; fit: number | null; init: number | null; displaced: boolean | null; bids: number
    leader: boolean | null; layoffs90: number | null; ai: number
  }[]>`
    select b.id, coalesce(b."knownAs", b.name) as name, b.state, b."fitScore" as fit, i.init, i.displaced, i.leader,
      (select count(*)::int from "BoardBid" x where x."boardId" = b.id and x.status = 'OPEN' and x."junkReason" is null
         and (x.deadline is null or x.deadline >= ${now})) as bids,
      (select sum(w.employees)::int from "WarnNotice" w where w."workforceBoardId" = b.id and w."dismissedAt" is null
         and coalesce(w."effectiveDate", w."noticeDate") between ${d90} and ${now}) as layoffs90,
      (select count(*)::int from "WorkforceAreaSignal" s where s."boardId" = b.id and s.kind = 'AI_CONCERN') as ai
    from "WorkforceBoard" b
    left join lateral (
      select max(score) as init, bool_or("servesDisplaced") as displaced,
        bool_or(sponsor ~* ${LEADER} or summary ~* '(mayor|county executive)') as leader
      from "WorkforceInitiative" where b.id = any("boardIds") and status in ('ACTIVE', 'ANNOUNCED') and "supersededAt" is null and "mergedIntoId" is null
    ) i on true
    where b.id = any(${boardIds}::text[])` : []
  const board = new Map(boards.map((b) => [b.id, b]))
  const states = [...new Set(boards.map((b) => b.state))]
  const governorStates = new Set(states.length ? (await prisma.$queryRaw<{ state: string }[]>`
    select distinct state from "WorkforceInitiative" where level = 'STATE' and state = any(${states}::text[]) and status in ('ACTIVE', 'ANNOUNCED')
      and "supersededAt" is null and "mergedIntoId" is null and (sponsor ~* '(governor|gov\\.)' or summary ~* 'governor')`).map((r) => r.state) : [])

  const yearAgo = now.getTime() - 365 * DAY
  for (const l of leads) {
    const ns = byOrg.get(l.orgId) ?? []
    // The lead's layoff is its most recent notice; the size is that notice's headcount.
    const latest = [...ns].sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))[0]
    const cid = l.companyId ?? latest?.companyId ?? null
    const c = company.get(cid ?? '')
    const b = board.get(latest?.boardId ?? '') ?? board.get(ns.find((x) => x.boardId && board.has(x.boardId))?.boardId ?? '')
    const keysHere = new Set(ns.map((x) => x.key))
    const provided = ns.find((x) => x.provider) ?? ns.find((x) => x.note)
    const recent = ns.filter((x) => (x.at?.getTime() ?? 0) >= yearAgo)
    out.set(l.orgId, {
      sizeBand: c?.band ?? [...keysHere].map((k) => curated.get(k)).find(Boolean) ?? null,
      opened12mo: c?.opened ?? null, hiringStates: c?.states ?? null,
      layoffEmployees: latest?.employees ?? null,
      noticeStates: new Set(recent.filter((x) => x.state).map((x) => x.state)).size,
      layoffDate: latest?.at ?? null,
      workCollar: ns.find((x) => x.collar === 'white')?.collar ?? latest?.collar ?? null,
      sameBuyerLeads: cid ? Math.max(0, (leadsPerCompany.get(cid) ?? 1) - 1) : 0,
      notices12mo: recent.length,
      outplacementProvider: provided?.provider ?? null, outplacementNote: provided?.note ?? null,
      newsHeadlines: [...keysHere].flatMap((k) => newsBy.get(k) ?? []),
      board: b ? {
        name: b.name, fitScore: b.fit, initiativeScore: b.init, servesDisplaced: !!b.displaced, openBids: b.bids,
        localLeaderBacked: !!b.leader, governorBacked: governorStates.has(b.state),
        // Other layoffs: the board's 90-day total less this layoff's own people when it falls inside the window.
        otherLayoffs90d: Math.max(0, (b.layoffs90 ?? 0) - (latest && latest.boardId === b.id && latest.at && latest.at >= d90 && latest.at <= now ? latest.employees ?? 0 : 0)),
        aiConcern: b.ai,
      } : null,
    })
  }
  return out
}

/**
 * Employers of open outplacement leads whose size nobody knows yet (no band on the company, nothing in the size cache), A-graded
 * leads first, then the most recent. The crm-scores cron classifies a batch a night (classifyCompanySizes) so the size part of the
 * score rests on a real estimate. Each is asked once (Company.sizeCheckedAt): until 2026-12-31 the names the model could not place
 * came back every night and held up the rest of the queue. One narrow query, at most `limit` rows.
 */
export async function unsizedOutplacementEmployers(limit: number): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.$queryRaw<{ id: string; name: string }[]>`
    select c.id, c.name from "CrmOpportunity" o
      join "CrmPipeline" p on p.id = o."pipelineId" and p.key = 'outplacement'
      join "CrmOrganization" org on org.id = o."orgId"
      join "Company" c on c.id = org."companyId"
    where o.outcome = 'OPEN' and c."sizeBand" is null and c."sizeCheckedAt" is null
      and not exists (select 1 from "CompanySizeLookup" l where l."companyNameNormalized" = c."canonicalNameNormalized")
    order by (o."leadQuality" = 'A') desc, o."createdAt" desc
    limit ${limit}`
  const curated = new Set(COMPANY_SIZE_TIERS.map((t) => normalizeOrgName(t.name)))
  return rows.filter((r) => !curated.has(normalizeOrgName(r.name)))
}
