import 'server-only'
import type { CrmDealStatus, CrmLeadQuality } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { isDecisionMakerTitle, daysSince, type ProspectInput } from '@/lib/crm/org-prospect'
import { isWarmPerson } from '@/lib/mailing/warm-rules'
import { dealTypeForPipeline, deadlineStage, isRfpText, rollUp, type DealScore, type DealType, type LeadPart, type LeadRollUp } from './core'
import {
  NO_CONTACTS, partsFromBreakdown, scoreCollege, scoreEmployerHiring, scoreEmployerOutplacement, scoreGrant, scoreInvestment, scoreRfp,
  scoreWorkforce, type ContactFacts, type StandingFacts,
} from './scorers'

/**
 * Nightly: scores every CRM organization that is a lead and writes its one lead score (CrmOrganization.leadScore, leadDealType,
 * leadScores, leadScoreAt), and stamps each open opportunity with its org's score for the deal type its pipeline sets. Called by
 * recomputeCrmScores (the crm-scores cron), which passes the outplacement lead scores it has just worked out.
 *
 * Which orgs: one with a person, an opportunity, an activity, a chamber, college, investor, bid, grant or directory link, a
 * non-employer type or a hiring client: ~25k of ~127k. The ~110k bare employer-directory copies are not leads and are skipped.
 *
 * Rows a run (2026-12-22): ~25k narrow orgs (~5 MB), ~28k affiliations with their person (~7 MB), ~7k open opportunities, ~3.5k
 * deadlines, ~700 investor profiles, ~450 chambers and ~3.9k colleges with their parts (~6 MB), ~1.3k bids, ~13k directory rows
 * (name, state, score: ~1 MB) and the parts of the matched ones (~3 MB), the hiring profiles of the scored employers (~1 MB): about
 * 25 MB, once a night. Writes ~25k org rows (~2 KB of parts each) and ~7k opportunities.
 */

const CHUNK = 500
const NON_EMPLOYER_WORKFORCE = /\b(workforce|labor|employment|economic development|job centers?|careersource|career ?source|chambers?|edc|rapid response|works|commerce|talent)\b/i

/** "Name (ST)" and "Name" are the same body; punctuation and case do not matter. */
export const nameKey = (n: string) => n.toLowerCase().replace(/\s*\([a-z]{2}\)\s*$/i, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

type OrgRow = {
  id: string; name: string; canon: string; orgTypes: string[]; usState: string | null; companyId: string | null
  grade: CrmLeadQuality; gradeSetBy: string | null; dealStatus: CrmDealStatus | null; focus: string | null; hiringClient: boolean
}

export interface LeadScoreRun { organizations: number; scored: number; byType: Partial<Record<DealType, number>>; opportunities: number }

export async function recomputeLeadScores(opts: {
  now: Date
  commit: boolean
  /** The outplacement lead score of each org's best open outplacement opportunity (from recomputeCrmScores). */
  outplacement: Map<string, { score: number; why: string; title: string }>
}): Promise<LeadScoreRun & { sample: Map<string, LeadRollUp> }> {
  const { now } = opts
  const yearAgo = new Date(now.getTime() - 365 * 86_400_000)

  const orgs = await prisma.$queryRaw<OrgRow[]>`
    select o.id, o.name, o."canonicalNameNormalized" canon, o."orgTypes"::text[] "orgTypes", o."usState", o."companyId",
      o."leadQuality" grade, o."leadQualitySetBy" "gradeSetBy", o."dealStatus", left(o.focus, 600) focus, o."hiringClient"
    from "CrmOrganization" o
    where not (o."orgTypes" <@ array['EMPLOYER']::"CrmOrgType"[]) or o."hiringClient"
      or exists (select 1 from "CrmAffiliation" a where a."orgId" = o.id)
      or exists (select 1 from "CrmOpportunity" x where x."orgId" = o.id)
      or exists (select 1 from "CrmActivity" y where y."orgId" = o.id)
      or exists (select 1 from "ChamberProspect" c where c."crmOrganizationId" = o.id)
      or exists (select 1 from "LocalCollege" l where l."crmOrgId" = o.id)
      or exists (select 1 from "CrmInvestorProfile" i where i."orgId" = o.id)
      or exists (select 1 from "BoardBid" b where b."orgId" = o.id)
      or exists (select 1 from "GeoOrgLead" g where g."crmOrganizationId" = o.id)`

  // ── people: who we can reach, by the outreach rules (deliverable and not suppressed; warm by the written rule) ──
  const [affs, suppressed, replied, meetings, routes] = await Promise.all([
    prisma.$queryRaw<{ orgId: string; title: string | null; personId: string; email: string | null; status: string | null; src: string | null; warmth: string; connected: boolean; degree: string | null }[]>`
      select a."orgId", a.title, p.id "personId", p.email, p."emailVerifiedStatus" status, p."emailSource" src, p.warmth::text warmth,
        (p."connectedAt" is not null) connected, p."linkedinDegree" degree
      from "CrmAffiliation" a join "CrmPerson" p on p.id = a."personId"
      where p."deletedAt" is null and p."mergedIntoId" is null`,
    prisma.$queryRaw<{ email: string }[]>`select lower(email) email from "MailingSuppression"`,
    prisma.$queryRaw<{ personId: string }[]>`select distinct "personId" from "CrmActivity" where type = 'EMAIL' and direction = 'INBOUND' and "personId" is not null`,
    prisma.$queryRaw<{ orgId: string; n: number }[]>`select "orgId", count(*)::int n from "CrmActivity" where type = 'MEETING' and "orgId" is not null group by 1`,
    prisma.$queryRaw<{ orgId: string; n: number }[]>`select "targetOrgId" "orgId", count(*)::int n from "CrmIntroPath" where "targetOrgId" is not null group by 1`,
  ])
  const supp = new Set(suppressed.map((s) => s.email))
  const repliedSet = new Set(replied.map((r) => r.personId))
  const meetingsBy = new Map(meetings.map((m) => [m.orgId, m.n]))
  const routesBy = new Map(routes.map((m) => [m.orgId, m.n]))
  const contactsBy = new Map<string, ContactFacts>()
  const seen = new Set<string>()
  for (const a of affs) {
    const k = `${a.orgId}:${a.personId}`
    const c = contactsBy.get(a.orgId) ?? { ...NO_CONTACTS }
    if (!seen.has(k)) {
      seen.add(k)
      c.named++
      if (a.email && ['deliverable', 'valid'].includes((a.status ?? '').toLowerCase()) && !supp.has(a.email.toLowerCase())) c.emailable++
      if (isWarmPerson({ warmth: a.warmth, emailSource: a.src, linkedinDegree: a.degree, connected: a.connected, engagedBefore: repliedSet.has(a.personId) })) c.warm++
    }
    if (isDecisionMakerTitle(a.title)) c.decisionMakers++
    contactsBy.set(a.orgId, c)
  }
  const contactsFor = (id: string): ContactFacts => ({ ...(contactsBy.get(id) ?? NO_CONTACTS), meetings: meetingsBy.get(id) ?? 0, routesIn: routesBy.get(id) ?? 0 })

  // ── deals and their dates ──
  const [opps, deadlines, investors, chambers, colleges, bids, funding] = await Promise.all([
    prisma.$queryRaw<{ id: string; orgId: string | null; key: string; title: string; priority: number; amount: number | null; eligibility: string }[]>`
      select x.id, x."orgId", p.key, x.title, x."priorityScore" priority, x."amountUsdMax" amount, x.eligibility::text eligibility
      from "CrmOpportunity" x join "CrmPipeline" p on p.id = x."pipelineId" where x.outcome = 'OPEN'`,
    prisma.$queryRaw<{ orgId: string | null; oppId: string | null; dueAt: Date; label: string | null }[]>`
      select "orgId", "opportunityId" "oppId", "dueAt", label from "CrmDeadline" where "dueAt" is not null and "dueAt" >= ${yearAgo} and kind::text <> 'EVENT'`,
    prisma.$queryRaw<{ orgId: string; funderKind: string | null; eligibility: string; stageFocus: string[]; checkMin: number | null; checkMax: number | null; thesis: string | null }[]>`
      select "orgId", "funderKind"::text "funderKind", eligibility::text eligibility, "stageFocus", "checkSizeMinUsd" "checkMin", "checkSizeMaxUsd" "checkMax", left(thesis, 600) thesis
      from "CrmInvestorProfile"`,
    prisma.$queryRaw<{ orgId: string; score: number; breakdown: unknown }[]>`
      select distinct on ("crmOrganizationId") "crmOrganizationId" "orgId", "leadScore" score, "leadBreakdown" breakdown from "ChamberProspect"
      where "crmOrganizationId" is not null and "leadScore" is not null and "dismissedAt" is null order by "crmOrganizationId", "leadScore" desc`.catch(() => []),
    prisma.$queryRaw<{ orgId: string; score: number | null; tier: string | null; parts: unknown }[]>`
      select distinct on ("crmOrgId") "crmOrgId" "orgId", score, tier, "scoreParts" parts from "LocalCollege"
      where "crmOrgId" is not null order by "crmOrgId", score desc nulls last`,
    prisma.$queryRaw<{ orgId: string; title: string; status: string; deadline: Date | null; contactName: string | null }[]>`
      select "orgId", title, status, coalesce(deadline, case when status = 'OPEN' then null else "lastSeenAt" end) deadline, "contactName"
      from "BoardBid" where "orgId" is not null and status in ('OPEN', 'CLOSED')
        and (deadline is null or deadline >= ${yearAgo}) and (status = 'OPEN' or coalesce(deadline, "lastSeenAt") >= ${yearAgo})`,
    prisma.$queryRaw<{ orgId: string; title: string; kind: string; eligibility: string; closesAt: Date | null; ceiling: number | null }[]>`
      select "orgId", title, kind, eligibility, "closesAt", "awardCeiling" ceiling from "FundingOpportunity"
      where "orgId" is not null and ("closesAt" is null or "closesAt" >= ${yearAgo})`.catch(() => []),
  ])
  const group = <T, K>(rows: T[], key: (r: T) => K | null) => {
    const m = new Map<K, T[]>()
    for (const r of rows) { const k = key(r); if (k != null) m.set(k, [...(m.get(k) ?? []), r]) }
    return m
  }
  const oppsBy = group(opps, (o) => o.orgId)
  const deadlinesByOrg = group(deadlines, (d) => d.orgId)
  const deadlinesByOpp = group(deadlines, (d) => d.oppId)
  const investorBy = new Map(investors.map((i) => [i.orgId, i]))
  const chamberBy = new Map(chambers.map((c) => [c.orgId, c]))
  const collegeBy = new Map(colleges.map((c) => [c.orgId, c]))
  const bidsBy = group(bids, (b) => b.orgId)
  const fundingBy = group(funding, (f) => f.orgId)
  /** The next open date, else the latest one passed within a year. */
  const pickDate = (ds: (Date | null | undefined)[]): Date | null => {
    const v = ds.filter((d): d is Date => !!d && deadlineStage(d, now) !== 'expired')
    const open = v.filter((d) => d >= now).sort((a, b) => a.getTime() - b.getTime())[0]
    return open ?? v.sort((a, b) => b.getTime() - a.getTime())[0] ?? null
  }

  // ── directories: workforce boards, job centers, economic development orgs, nonprofit leads; matched by name and state ──
  const [wbs, ajcs, lpos, geos] = await Promise.all([
    prisma.$queryRaw<{ id: string; name: string; state: string; score: number }[]>`select id, name, state, "fitScore" score from "WorkforceBoard" where "fitScore" is not null`,
    prisma.$queryRaw<{ id: string; name: string; state: string; score: number }[]>`select id, name, state, "fitScore" score from "AmericanJobCenter" where "fitScore" is not null`,
    prisma.$queryRaw<{ id: string; name: string; state: string; score: number }[]>`select id, name, state, "fitScore" score from "LocalPartnerOrg" where "fitScore" is not null`,
    prisma.$queryRaw<{ id: string; name: string; state: string; score: number; crm: string | null }[]>`
      select id, name, state, "fitScore" score, "crmOrganizationId" crm from "GeoOrgLead" where "fitScore" is not null and "dismissedAt" is null and kind <> 'CHAMBER'`,
  ])
  type Dir = { table: 'WorkforceBoard' | 'AmericanJobCenter' | 'LocalPartnerOrg' | 'GeoOrgLead'; id: string; state: string; score: number; source: string }
  const dirByKey = new Map<string, Dir[]>()
  const addDir = (rows: { id: string; name: string; state: string; score: number }[], table: Dir['table'], source: string) => {
    for (const r of rows) { const k = nameKey(r.name); dirByKey.set(k, [...(dirByKey.get(k) ?? []), { table, id: r.id, state: r.state, score: r.score, source }]) }
  }
  addDir(wbs, 'WorkforceBoard', 'workforce board fit score')
  addDir(ajcs, 'AmericanJobCenter', 'job center fit score')
  addDir(lpos, 'LocalPartnerOrg', 'economic development fit score')
  addDir(geos, 'GeoOrgLead', 'nonprofit partner fit score')
  const geoByCrm = group(geos.filter((g) => g.crm), (g) => g.crm)
  const dirMatches = new Map<string, Dir[]>()
  for (const o of orgs) {
    const byLink = (geoByCrm.get(o.id) ?? []).map((g) => ({ table: 'GeoOrgLead' as const, id: g.id, state: g.state, score: g.score, source: 'nonprofit partner fit score' }))
    const byName = (dirByKey.get(nameKey(o.name)) ?? []).filter((d) => !o.usState || !d.state || d.state === o.usState)
    const all = [...byLink, ...byName.filter((d) => !byLink.some((l) => l.id === d.id))]
    if (all.length) dirMatches.set(o.id, all.sort((a, b) => b.score - a.score).slice(0, 3))
  }
  // Parts only for the matched rows.
  const want = new Map<Dir['table'], string[]>()
  for (const ds of dirMatches.values()) for (const d of ds) want.set(d.table, [...new Set([...(want.get(d.table) ?? []), d.id])])
  const breakdown = new Map<string, unknown>()
  for (const [table, tids] of want) {
    for (let i = 0; i < tids.length; i += 2000) {
      const c = tids.slice(i, i + 2000)
      const rows = table === 'WorkforceBoard' ? await prisma.$queryRaw<{ id: string; b: unknown }[]>`select id, "fitBreakdown" b from "WorkforceBoard" where id = any(${c})`
        : table === 'AmericanJobCenter' ? await prisma.$queryRaw<{ id: string; b: unknown }[]>`select id, "fitBreakdown" b from "AmericanJobCenter" where id = any(${c})`
          : table === 'LocalPartnerOrg' ? await prisma.$queryRaw<{ id: string; b: unknown }[]>`select id, "fitBreakdown" b from "LocalPartnerOrg" where id = any(${c})`
            : await prisma.$queryRaw<{ id: string; b: unknown }[]>`select id, "fitBreakdown" b from "GeoOrgLead" where id = any(${c})`
      for (const r of rows) breakdown.set(`${table}:${r.id}`, r.b)
    }
  }

  // ── employers: hiring profile and work history ──
  const companyIds = [...new Set(orgs.filter((o) => o.companyId && (o.orgTypes.includes('EMPLOYER') || o.orgTypes.includes('OUTPLACEMENT_LEAD') || o.hiringClient)).map((o) => o.companyId!))]
  const hiring = new Map<string, { openNow: number; senior: number; warnN: number; warnEmp: number | null; lastWarnAt: Date | null; news: number }>()
  for (let i = 0; i < companyIds.length; i += 5000) {
    const c = companyIds.slice(i, i + 5000)
    for (const h of await prisma.$queryRaw<{ companyId: string; openNow: number; dp: number | null; warnN: number; warnEmp: number | null; lastWarnAt: Date | null; news: number }[]>`
      select "companyId", coalesce("openNow", 0) "openNow", "directorPlusShare" dp, coalesce("warnFilings12mo", 0) "warnN", "warnEmployees12mo" "warnEmp", "lastWarnAt", coalesce("layoffNews12mo", 0) news
      from "CompanyHiringProfile" where "companyId" = any(${c})`) {
      hiring.set(h.companyId, { openNow: h.openNow, senior: Math.round(h.openNow * (h.dp ?? 0)), warnN: h.warnN, warnEmp: h.warnEmp, lastWarnAt: h.lastWarnAt, news: h.news })
    }
  }
  const alumni = new Map((await prisma.$queryRaw<{ k: string; n: number }[]>`
    select "companyNameNormalized" k, count(distinct "candidateId")::int n from "WorkHistoryEntry" group by 1`).map((r) => [r.k, r.n]))

  // ── score ──
  const results = new Map<string, LeadRollUp>()
  const byType: Partial<Record<DealType, number>> = {}
  for (const o of orgs) {
    const t = new Set(o.orgTypes)
    const ownerGrade: CrmLeadQuality = o.gradeSetBy === 'AUTO' ? 'UNGRADED' : o.grade
    const contacts = contactsFor(o.id)
    const standing: StandingFacts = { dealStatus: o.dealStatus, ownerGrade, meetings: contacts.meetings }
    const myOpps = oppsBy.get(o.id) ?? []
    const inv = investorBy.get(o.id)
    const funderKind = inv?.funderKind ?? null
    const oppTypes = myOpps.map((x) => ({ x, type: dealTypeForPipeline(x.key, x.title, funderKind) }))
    const has = (d: DealType) => oppTypes.some((p) => p.type === d)
    const scores: DealScore[] = []

    // employer
    const h = o.companyId ? hiring.get(o.companyId) : undefined
    const employer = t.has('EMPLOYER') || t.has('OUTPLACEMENT_LEAD') || o.hiringClient || has('EMPLOYER_HIRING') || has('EMPLOYER_OUTPLACEMENT')
    if (employer) {
      const p: ProspectInput = {
        layoff: { notices: h?.warnN ?? 0, employees: h?.warnEmp ?? null, daysSinceLatest: h?.lastWarnAt ? daysSince(h.lastWarnAt, now.getTime()) : null, hiringAgain: false },
        openRoles: h?.openNow ?? 0, seniorRoles: h?.senior ?? 0, candidatesApplied: 0, candidatesWhoWorkedHere: alumni.get(o.canon) ?? 0,
        contacts: contacts.named, decisionMakers: contacts.decisionMakers, routesIn: contacts.routesIn, meetings: contacts.meetings,
        daysSinceLastTouch: null, inTheNews: h?.news ?? 0, leadQuality: ownerGrade, dealStatus: o.dealStatus, opportunities: myOpps.length,
      }
      if (t.has('EMPLOYER') || o.hiringClient || has('EMPLOYER_HIRING')) scores.push(scoreEmployerHiring(p))
      if (t.has('OUTPLACEMENT_LEAD') || has('EMPLOYER_OUTPLACEMENT') || (h?.warnN ?? 0) > 0) scores.push(scoreEmployerOutplacement(p, opts.outplacement.get(o.id) ?? null))
    }

    // workforce
    const ch = chamberBy.get(o.id)
    const dirs = dirMatches.get(o.id) ?? []
    const workforceOpps = oppTypes.filter((p) => p.type === 'WORKFORCE').map((p) => p.x)
    const workforceName = (t.has('GOVERNMENT') || t.has('NONPROFIT') || t.has('OTHER') || t.has('THINK_TANK') || t.size === 0) && NON_EMPLOYER_WORKFORCE.test(o.name)
    if (ch || dirs.length || workforceOpps.length || t.has('WORKFORCE_PROVIDER') || workforceName) {
      const stored: { score: number; parts: LeadPart[]; source: string }[] = []
      if (ch) stored.push({ score: ch.score, parts: partsFromBreakdown(ch.breakdown), source: 'chamber lead score' })
      for (const d of dirs) stored.push({ score: d.score, parts: partsFromBreakdown(breakdown.get(`${d.table}:${d.id}`)), source: d.source })
      const ini = [...workforceOpps].sort((a, b) => b.priority - a.priority)[0]
      scores.push(scoreWorkforce({ stored, initiative: ini ? { score: ini.priority, title: ini.title } : null, text: `${o.name} ${o.focus ?? ''}`, contacts, standing }))
    }

    // college
    const col = collegeBy.get(o.id)
    if (col || t.has('UNIVERSITY')) scores.push(scoreCollege({ score: col?.score ?? null, tier: col?.tier ?? null, parts: col?.parts ?? null, contacts, standing }))

    // grants: funders and programs (a deadline up to a year past still counts: the next round, or the awardee as a partner)
    const grantOpps = oppTypes.filter((p) => p.type === 'GRANT').map((p) => p.x)
    const grantFunding = (fundingBy.get(o.id) ?? []).filter((f) => !isRfpText(f.title) && deadlineStage(f.closesAt, now) !== 'expired')
    if (t.has('FOUNDATION') || t.has('FUNDER_GRANT') || funderKind === 'GRANT' || funderKind === 'CORPORATE_PROGRAM' || grantOpps.length || grantFunding.length) {
      const dated = [
        ...grantOpps.flatMap((x) => (deadlinesByOpp.get(x.id) ?? []).map((d) => ({ at: d.dueAt, what: x.title }))),
        ...grantFunding.map((f) => ({ at: f.closesAt, what: f.title })),
        ...(deadlinesByOrg.get(o.id) ?? []).filter((d) => !d.oppId).map((d) => ({ at: d.dueAt, what: d.label ?? '' })),
      ]
      const at = pickDate(dated.map((d) => d.at))
      const subject = (at && dated.find((d) => d.at && d.at.getTime() === at.getTime())?.what) || grantOpps[0]?.title || grantFunding[0]?.title || null
      const amount = Math.max(0, ...grantOpps.map((x) => x.amount ?? 0), inv?.checkMax ?? 0, ...grantFunding.map((f) => f.ceiling ?? 0)) || null
      const elig = inv?.eligibility && inv.eligibility !== 'NOT_APPLICABLE' ? inv.eligibility : grantOpps.find((x) => x.eligibility !== 'NOT_APPLICABLE')?.eligibility ?? grantFunding[0]?.eligibility ?? inv?.eligibility ?? null
      scores.push(scoreGrant({
        text: [o.name, o.focus, inv?.thesis, ...grantOpps.map((x) => x.title), ...grantFunding.map((f) => f.title)].filter(Boolean).join(' '),
        eligibility: elig, amount, deadline: at, subject, contacts, standing, now,
      }))
    }

    // RFPs: every open or recently closed bid and RFP-like opportunity is scored; the best is kept
    for (const b of bidsBy.get(o.id) ?? []) {
      scores.push(scoreRfp({ title: b.title, listedOpen: b.status === 'OPEN', deadline: b.deadline, bidContact: b.contactName, contacts, standing, winner: null, now }))
    }
    for (const { x } of oppTypes.filter((p) => p.type === 'RFP')) {
      const due = pickDate((deadlinesByOpp.get(x.id) ?? []).map((d) => d.dueAt))
      const hadDates = (deadlinesByOpp.get(x.id) ?? []).length > 0
      if (!due && hadDates) continue // every date over a year past
      scores.push(scoreRfp({ title: x.title, listedOpen: true, deadline: due, bidContact: null, contacts, standing, winner: null, now }))
    }
    for (const f of (fundingBy.get(o.id) ?? []).filter((f) => isRfpText(f.title) && deadlineStage(f.closesAt, now) !== 'expired')) {
      scores.push(scoreRfp({ title: f.title, listedOpen: true, deadline: f.closesAt, bidContact: null, contacts, standing, winner: null, now }))
    }

    // investors
    const investor = t.has('VC_FUND') || t.has('ANGEL_SYNDICATE') || t.has('ACCELERATOR') || funderKind === 'INVESTMENT_FIRM' || funderKind === 'INDIVIDUAL_INVESTOR' || funderKind === 'ACCELERATOR' || has('INVESTMENT')
    if (investor) {
      scores.push(scoreInvestment({
        stageFocus: inv?.stageFocus ?? [], checkMin: inv?.checkMin ?? null, checkMax: inv?.checkMax ?? null,
        thesis: [inv?.thesis, o.focus].filter(Boolean).join(' '), contacts, standing,
      }))
    }

    const r = rollUp(scores)
    results.set(o.id, r)
    for (const s of r.leadScores) byType[s.type] = (byType[s.type] ?? 0) + 1
  }

  // ── opportunities carry their org's score for the type their pipeline sets ──
  const oppRows = opps.filter((x) => x.orgId && results.get(x.orgId)?.leadScore != null).map((x) => {
    const r = results.get(x.orgId!)!
    const type = dealTypeForPipeline(x.key, x.title, investorBy.get(x.orgId!)?.funderKind ?? null)
    const s = (type && r.leadScores.find((l) => l.type === type)) || r.leadScores[0]
    return { id: x.id, score: s.score, type: s.type }
  })

  if (opts.commit) {
    const rows = [...results.entries()]
    for (let i = 0; i < rows.length; i += CHUNK) {
      const c = rows.slice(i, i + CHUNK)
      await prisma.$executeRaw`UPDATE "CrmOrganization" t
        SET "leadScore" = u.s, "leadDealType" = u.d, "leadScores" = u.j::jsonb, "leadScoreAt" = ${now}
        FROM unnest(${c.map(([id]) => id)}::text[], ${c.map(([, r]) => r.leadScore)}::float8[], ${c.map(([, r]) => r.leadDealType)}::text[],
          ${c.map(([, r]) => JSON.stringify(r.leadScores))}::text[]) AS u(id, s, d, j)
        WHERE t.id = u.id`
    }
    // Orgs that stopped being leads (no link left) lose a score that no longer applies. Only this build's columns are touched.
    await prisma.$executeRaw`UPDATE "CrmOrganization" SET "leadScore" = null, "leadDealType" = null, "leadScores" = null, "leadScoreAt" = ${now}
      WHERE "leadScoreAt" < ${now} AND "leadScore" IS NOT NULL`
    for (let i = 0; i < oppRows.length; i += 2000) {
      const c = oppRows.slice(i, i + 2000)
      await prisma.$executeRaw`UPDATE "CrmOpportunity" t SET "leadScore" = u.s, "leadDealType" = u.d
        FROM unnest(${c.map((r) => r.id)}::text[], ${c.map((r) => r.score)}::float8[], ${c.map((r) => r.type)}::text[]) AS u(id, s, d) WHERE t.id = u.id`
    }
  }

  return {
    organizations: orgs.length, scored: [...results.values()].filter((r) => r.leadScore != null).length, byType, opportunities: oppRows.length,
    sample: results,
  }
}
