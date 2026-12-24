import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { US_STATES } from '@/lib/constants/us-states'
import { alertFilter, regionCountyOf } from '@/lib/regions/region-board'
import { REGION_ALERT_KIND } from '@/lib/regions/board-owner'
import type { RegionConfig } from '@/lib/regions/regions'
import { getMetroStats } from '@/lib/workforce/peer-compare-data'
import { placeToMetro } from './edo-reports-data'
import { grantPeriod, grantRegion, grantSpan, type GrantPeriod, type GrantProgramConfig } from './grant-config'
import { importCandidate, isMidSenior, matchesTargetJob, normalizeState, type LeadSource } from './grant-leads'
import { buildGrantProgram, emptyGrantInput, sampleGrantInput, type GrantProgramInput, type GrantProgramReport } from './grant-program'
import { hasTies, isMilitary } from './signup-audience'
import { confirmedApplications, hireReports } from '@/lib/regions/apply-confirm-server'
import { splitHireReports } from '@/lib/regions/apply-confirm'

// Reads behind the state grant section (grant-program.ts builds it). Per organization and window, bounded and held 10 minutes:
//   - board job clicks: BoardJobDay rows for the window by its primary key (≤ days × jobs clicked; a busy month ~3,000 × ~80 B)
//   - applications on the board: NativeJobApplication joined to the jobs posted through the board by the
//     ExclusiveJobPosting(postedThroughInstitutionId) index (≤ 50,000 × ~90 B; One Louisville today: none)
//   - its people: InstitutionMember with narrow candidate columns and two consents (≤ 20,000 × ~300 B; One Louisville: 210 rows,
//     ~60 KB), five JSON paths of each profile (~80 B a row), and each person's applications with the job's title and place
//     (≤ 50,000 × ~90 B)
//   - region job alerts: HomepageLead by the (kind, createdAt) index, filtered to the region (≤ 20,000 × ~150 B)
//   - imported leads (≤ 50,000 × ~100 B), mover check-ins that confirm a hire (≤ 10,000 × ~60 B), filled board jobs (≤ 1,000 rows)
//   - "Yes, I applied" answers to board Apply clicks and employers' monthly hire answers (src/lib/regions/apply-confirm-server.ts,
//     ≤ 50,000 and ≤ 10,000 × ~60 B; a handful today)
// One Louisville today: well under 1 MB a build. With a few dozen report views a day, under 0.05 GB a day.

const MAX_PEOPLE = 20_000
const stateName = (st: string | null | undefined) => (st ? US_STATES.find((s) => s.code === st.toUpperCase())?.name ?? null : null)

async function readInput(inst: { id: string; isDemo: boolean }, cfg: GrantProgramConfig, region: RegionConfig, from: Date, to: Date): Promise<{ input: GrantProgramInput; sample: boolean }> {
  if (inst.isDemo) return { input: sampleGrantInput(region, from, to), sample: true }
  const input = emptyGrantInput()
  const county = (st: string | null, city: string | null) => regionCountyOf(region, st, city)
  const [clicks, boardApps, members, alerts, imports, checkins, filled, stats, confirmed, hireAnswers] = await Promise.all([
    prisma.boardJobDay.findMany({ where: { institutionId: inst.id, day: { gte: from, lt: to } }, take: 100_000, select: { day: true, title: true, countyFips: true, clicks: true, applyClicks: true } }).catch(() => []),
    prisma.$queryRaw<{ at: Date; title: string; city: string | null; st: string | null }[]>`
      select a."createdAt" as at, p.title, p."locationCity" as city, p."locationState" as st
      from "ExclusiveJobPosting" p join "NativeJobApplication" a on a."postingId" = p.id
      where p."postedThroughInstitutionId" = ${inst.id} and a."createdAt" >= ${from} and a."createdAt" < ${to}
      limit 50000`.catch(() => []),
    prisma.institutionMember.findMany({
      where: { institutionId: inst.id, status: { not: 'OPTED_OUT' } },
      take: MAX_PEOPLE,
      select: {
        id: true, email: true, createdAt: true, claimedAt: true, candidateId: true, joinedVia: true, anonymous: true, campaignLink: true,
        candidate: { select: { currentCity: true, currentState: true, resumeLatestJobTitle: true, industryBucket: true, industryBuckets: true, highestLevelReached: true, journeyStage: true, journeyStageChangedAt: true } },
        consents: { where: { scope: { in: ['SHARE_NAME', 'SHARE_OUTCOME'] } }, orderBy: { changedAt: 'desc' }, take: 6, select: { scope: true, granted: true, changedAt: true } },
      },
    }),
    prisma.homepageLead.findMany({
      where: { kind: REGION_ALERT_KIND, searchLoc: region.slug, createdAt: { gte: new Date(Math.min(from.getTime(), grantSpan(cfg).from.getTime())), lt: to } },
      take: 20_000,
      select: { email: true, createdAt: true, homeState: true, followUpOrg: true, followUpAt: true, searchQ: true, situation: true, confirmedAt: true },
    }).catch(() => []),
    prisma.grantLeadImport.findMany({ where: { institutionId: inst.id, createdAt: { lt: to } }, take: 50_000, select: { email: true, state: true, target: true, consent: true, source: true, createdAt: true } }).catch(() => []),
    prisma.moverCheckIn.findMany({
      where: { institutionId: inst.id, OR: [{ job: 'region', countConsentAt: { not: null } }, { employerStatus: 'YES' }] },
      take: 10_000,
      select: { memberId: true, answeredAt: true, employerAnsweredAt: true, employerStatus: true },
    }).catch(() => []),
    prisma.boardJobStat.findMany({ where: { institutionId: inst.id, filled: 'yes', viaBoard: 'yes', answeredAt: { gte: from, lt: to } }, take: 1000, select: { postingId: true, answeredAt: true } }).catch(() => []),
    getMetroStats(),
    confirmedApplications(inst.id, from, to),
    hireReports(inst.id, to),
  ])
  input.confirmed.push(...confirmed)
  // Employers' monthly answers: a Yes naming a person is an employer-confirmed hire; a Yes with a job and no person, a filled job.
  const employerSaid = splitHireReports(hireAnswers)
  for (const c of clicks) input.clicks.push({ day: c.day, title: c.title, county: c.countyFips, clicks: c.clicks, applyClicks: c.applyClicks })
  for (const a of boardApps) input.applications.push({ at: new Date(a.at), title: a.title, county: county(a.st, a.city) })

  // What each person said at sign-up: the state-ties and military answers, the lived-before answer and a Come home for this org.
  const ids = [...new Set(members.map((m) => m.candidateId).filter((x): x is string => !!x))]
  const said = new Map<string, { military: string | null; ties: string[]; lived: string | null; home: string | null }>()
  const firstJob = new Map<string, { county: string | null; titles: string[] }>()
  for (let i = 0; i < ids.length; i += 5000) {
    const chunk = ids.slice(i, i + 5000)
    const [rows, apps] = await Promise.all([
      prisma.$queryRaw<{ id: string; military: string | null; ties: string | null; lived: string | null; home: string | null }[]>`
        select id, "journeyDetails"->'audience'->>'military' as military, "journeyDetails"->'audience'->'ties' #>> '{}' as ties,
          "journeyDetails"->'relocationIntent'->>'livedBefore' as lived, "journeyDetails"->'comeHome'->>'institutionId' as home
        from "CandidateProfile" where id = any(${chunk}::text[])`.catch(() => []),
      prisma.$queryRaw<{ cid: string; title: string; city: string | null; st: string | null }[]>`
        select a."candidateId" as cid, p.title, p."locationCity" as city, p."locationState" as st
        from "NativeJobApplication" a join "ExclusiveJobPosting" p on p.id = a."postingId"
        where a."candidateId" = any(${chunk}::text[]) order by a."createdAt" asc limit 50000`.catch(() => []),
    ])
    for (const r of rows) {
      let ties: string[] = []
      try { ties = r.ties ? (JSON.parse(r.ties) as string[]) : [] } catch { ties = [] }
      said.set(r.id, { military: r.military, ties: Array.isArray(ties) ? ties : [], lived: r.lived, home: r.home })
    }
    for (const a of apps) {
      const f = firstJob.get(a.cid) ?? { county: county(a.st, a.city), titles: [] }
      if (f.titles.length < 20) f.titles.push(a.title)
      firstJob.set(a.cid, f)
    }
  }
  const metroOf = await placeToMetro(stats?.metros ?? [])
  const metroName = new Map((stats?.metros ?? []).map((m) => [m.cbsa, m.name]))
  const marketOf = (city: string | null | undefined, st: string | null | undefined) => {
    const cbsa = metroOf(city, st)
    return (cbsa && metroName.get(cbsa)) || stateName(st)
  }
  const checkinHire = new Map<string, Date>()
  for (const [memberId, h] of employerSaid.hires) checkinHire.set(memberId, h.at)
  for (const c of checkins) {
    const at = c.employerStatus === 'YES' ? c.employerAnsweredAt ?? c.answeredAt : c.answeredAt
    if (at && (!checkinHire.has(c.memberId) || at < checkinHire.get(c.memberId)!)) checkinHire.set(c.memberId, at)
  }
  for (const m of members) {
    const c = m.candidate
    const joinedAt = m.candidateId ? m.claimedAt ?? m.createdAt : null
    const nameConsent = m.consents.find((x) => x.scope === 'SHARE_NAME')
    const shares = m.consents.find((x) => x.scope === 'SHARE_OUTCOME')?.granted !== false
    const s = m.candidateId ? said.get(m.candidateId) : undefined
    const job = m.candidateId ? firstJob.get(m.candidateId) : undefined
    if (joinedAt) input.signups.push({ at: joinedAt, market: marketOf(c?.currentCity, c?.currentState) })
    if (nameConsent?.granted) input.helpRequests.push({ at: nameConsent.changedAt })
    // A hire: reported (sharing the outcome) or confirmed in a mover check-in; each person once, at the earliest date.
    const landed = c?.journeyStage === 'LANDED' && shares ? c.journeyStageChangedAt : null
    const hiredAt = [landed, checkinHire.get(m.id) ?? null].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0]
    if (hiredAt) input.hires.push({ person: m.id, at: hiredAt, county: job?.county ?? employerSaid.hires.get(m.id)?.county ?? null })
    if (!joinedAt) continue
    const source: LeadSource = m.campaignLink ? 'campaign' : m.joinedVia && m.joinedVia !== 'campaign' ? 'other' : 'board'
    input.leads.push({
      email: m.email, source, at: nameConsent?.granted && nameConsent.changedAt > joinedAt ? nameConsent.changedAt : joinedAt,
      state: normalizeState(c?.currentState), anonymous: m.anonymous, consent: !!nameConsent?.granted,
      targetJob: matchesTargetJob([c?.resumeLatestJobTitle, ...(job?.titles ?? [])], [c?.industryBucket, ...(c?.industryBuckets ?? [])], cfg),
      audience: { ties: hasTies(s?.ties) || s?.home === inst.id || s?.lived === 'yes', military: isMilitary(s?.military), midSenior: isMidSenior(c?.highestLevelReached, cfg) },
      county: job?.county ?? null,
    })
  }
  for (const a of alerts) {
    const f = alertFilter(region, { searchQ: a.searchQ, industry: a.situation })
    const industry = region.industries.find((i) => i.slug === f.industry)
    if (a.createdAt >= from) input.alerts.push({ at: a.createdAt, market: stateName(a.homeState) })
    input.leads.push({
      email: cfg.alertNeedsConfirmedEmail && !a.confirmedAt ? null : a.email, source: 'board', at: a.followUpAt ?? a.createdAt,
      state: normalizeState(a.homeState), anonymous: false, consent: a.followUpOrg === inst.id,
      targetJob: matchesTargetJob([f.q], industry?.buckets ?? [], cfg), audience: { ties: false, military: false, midSenior: false }, county: null,
    })
  }
  for (const r of imports) {
    input.leads.push(importCandidate(r, cfg))
    input.imported.push({ at: r.createdAt, market: stateName(r.state) })
  }
  if (filled.length) {
    const posts = await prisma.exclusiveJobPosting.findMany({ where: { id: { in: filled.map((f) => f.postingId) } }, take: filled.length, select: { id: true, locationCity: true, locationState: true } }).catch(() => [])
    const where = new Map(posts.map((p) => [p.id, county(p.locationState, p.locationCity)]))
    for (const f of filled) if (f.answeredAt) input.filledJobs.push({ at: f.answeredAt, county: where.get(f.postingId) ?? null })
  }
  // A job the employer marked filled in the monthly note, once, unless it was already marked on the job itself.
  const markedOnJob = new Set(filled.map((f) => f.postingId))
  for (const [postingId, f] of employerSaid.filled) if (!markedOnJob.has(postingId) && f.at >= from && f.at < to) input.filledJobs.push({ at: f.at, county: f.county })
  return { input, sample: false }
}

const heldInput = memoTtl(
  10 * 60_000,
  (inst: { id: string; isDemo: boolean }, cfg: GrantProgramConfig, region: RegionConfig, from: Date, to: Date) => `${inst.id}|${cfg.key}|${from.toISOString()}|${to.toISOString()}`,
  readInput,
)

/** The grant section for one period: the input read from the grant's start (for the goals and once-per-person leads) to its end. */
export async function loadGrantProgram(inst: { id: string; isDemo: boolean }, cfg: GrantProgramConfig, period: Pick<GrantPeriod, 'key' | 'label' | 'from' | 'to'> & { due?: Date }, now = new Date()): Promise<GrantProgramReport | null> {
  const region = grantRegion(cfg)
  if (!region) return null
  const span = grantSpan(cfg)
  const from = new Date(Math.min(span.from.getTime(), period.from.getTime()))
  const { input, sample } = await heldInput(inst, cfg, region, from, period.to)
  return buildGrantProgram(input, cfg, region, period, { sample, now, periods: cfg.periods.map(grantPeriod).map((p) => ({ key: p.key, label: p.label })) })
}
