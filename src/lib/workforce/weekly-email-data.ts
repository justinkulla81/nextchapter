import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { buildEmailClickUrl } from '@/lib/email/click-link'
import { orgAppUrl } from '@/lib/org-hosts'
import { captureServerEvent } from '@/lib/posthog/server'
import { readBoardFigure, writeBoardFigure } from '@/lib/jobs/stored-board-figures'
import { getStateCounties } from '@/lib/places/places'
import { cityFromAddress, countyKey, placeKey, placeKeys } from '@/lib/workforce/places'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { SECTOR_LABELS, naicsSector } from '@/lib/workforce/sector'
import { ALL_METROS, recruitMatches, type DemoSnapshot, type MetroTracking } from '@/lib/demo/louisville-talent'
import type { MetroStat } from '@/lib/rankings/metro-places'
import OrgWeeklyEmail from '@/emails/org-weekly'
import { orgMarkets } from './org-markets'
import { metroStates, shortMetroName } from './org-markets-rules'
import { claimsSummary, type ClaimsFigure } from './ui-claims'
import { buildWeeklyEmail, previousWeek, weekOf, weeklyEmailKey, withWeek, type MetroWeek, type OrgWeek, type WeeklyEmail, type WeeklyHistory } from './weekly-email'

// The Monday "what changed" email (./weekly-email.ts) for economic development organizations that turned it on
// (Institution.enabledFeatures.weeklyEmail). Data use per run: the stored figures (metro-stats ~0.4 MB held an hour, the One
// Louisville snapshot ~60 KB, 'ui-claims' ~100 KB, 'org-weekly-history' < 5 KB), WARN notices of the last 14 days in the metros'
// states (narrow, at most 2,000 rows x ~200 B = 0.4 MB) and two member counts per organization. Once a week: ~1 MB.

const DAY = 86_400_000
const FROM = 'NextChapter <support@launchyournextchapter.com>'

interface Notice { state: string | null; county: string | null; address: string | null; employer: string; employees: number | null; industry: string | null; at: Date }

interface Shared {
  now: Date
  snapshot: DemoSnapshot | null
  claims: ClaimsFigure | null
  history: WeeklyHistory | null
  /** Notices of the last 14 days, by state. */
  notices: Map<string, Notice[]>
}

async function loadNotices(states: string[], now: Date): Promise<Map<string, Notice[]>> {
  const since = new Date(now.getTime() - 14 * DAY)
  const rows = states.length
    ? await prisma.warnNotice.findMany({
        where: { dismissedAt: null, state: { in: states }, OR: [{ noticeDate: { gte: since } }, { noticeDate: null, effectiveDate: { gte: since } }] },
        select: { state: true, county: true, address: true, employer: true, employees: true, industry: true, noticeDate: true, effectiveDate: true },
        take: 2000,
      })
    : []
  const out = new Map<string, Notice[]>()
  const seen = new Set<string>()
  for (const r of rows) {
    const at = r.noticeDate ?? r.effectiveDate
    if (!at || !r.state) continue
    // Some states list one notice twice: count it once.
    const dup = `${r.state}|${r.employer.toLowerCase()}|${at.toISOString().slice(0, 10)}|${r.employees}`
    if (seen.has(dup)) continue
    seen.add(dup)
    const list = out.get(r.state) ?? []
    list.push({ state: r.state, county: r.county, address: r.address, employer: r.employer, employees: r.employees, industry: r.industry, at })
    out.set(r.state, list)
  }
  return out
}

/** The notices placed in a metro: by the county they name, else the city in their address. */
async function noticesIn(metro: MetroStat, shared: Shared): Promise<Notice[]> {
  const counties = new Set(metro.counties)
  const { placeCounty } = await loadCountyContext()
  const out: Notice[] = []
  for (const st of metroStates(metro)) {
    const list = shared.notices.get(st) ?? []
    if (!list.length) continue
    const byName = new Map((await getStateCounties(st).catch(() => [])).map((c) => [countyKey(c.name), c.fips]))
    for (const n of list) {
      let fips = (n.county ?? '').split(/[,;/&]| and /i).map((c) => byName.get(countyKey(c))).find((f) => f && counties.has(f))
      if (!fips) {
        const city = cityFromAddress(n.address, st)
        fips = city ? [placeKey(city), ...placeKeys(city)].map((k) => placeCounty[`${st}|${k}`]).find((f) => f && counties.has(f)) : undefined
      }
      if (fips) out.push(n)
    }
  }
  return out
}

const tracking = (snap: DemoSnapshot | null, cbsa: string): MetroTracking | null => {
  const key = ALL_METROS.find((m) => m.cbsa === cbsa)?.key
  return (key && snap?.tracking.find((t) => t.key === key)) || null
}

/** The region's open degree jobs in the occupations a market's laid-off workers held, counted once per occupation. */
function matchedJobs(snap: DemoSnapshot | null, regionCbsa: string | null, marketCbsa: string): number | null {
  if (!regionCbsa) return null
  const region = tracking(snap, regionCbsa)
  const market = tracking(snap, marketCbsa)
  if (!region || !market || region.key !== 'louisville') return null
  const bySoc = new Map<string, number>()
  for (const m of recruitMatches(market, region, 25)) for (const x of m.matches) bySoc.set(x.soc, Math.max(bySoc.get(x.soc) ?? 0, x.louisvilleOpen))
  const n = [...bySoc.values()].reduce((s, v) => s + v, 0)
  return n > 0 ? n : null
}

async function metroWeek(metro: MetroStat, role: MetroWeek['role'], regionCbsa: string | null, shared: Shared): Promise<MetroWeek> {
  const placed = await noticesIn(metro, shared)
  const cut = shared.now.getTime() - 7 * DAY
  const last = placed.filter((n) => n.at.getTime() >= cut)
  const prev = placed.filter((n) => n.at.getTime() < cut)
  const top = [...last].sort((a, b) => (b.employees ?? 0) - (a.employees ?? 0))[0]
  const sector = top ? naicsSector(top.industry) : null
  const t = tracking(shared.snapshot, metro.cbsa)
  const prevWeek = previousWeek(shared.history, weekOf(shared.now))
  const st = metroStates(metro)[0]
  const c = st && shared.claims ? claimsSummary(st, shared.claims.states[st]) : null
  return {
    cbsa: metro.cbsa,
    name: shortMetroName(metro.name),
    role,
    degreeOpen: t?.degree ?? null,
    degreeOpenPrev: t && prevWeek ? prevWeek.degree[metro.cbsa] ?? null : null,
    layoffWorkers7: last.reduce((s, n) => s + (n.employees ?? 0), 0),
    layoffWorkersPrev7: prev.reduce((s, n) => s + (n.employees ?? 0), 0),
    layoffNotices7: last.length,
    topLayoff: top ? { employer: top.employer, workers: top.employees ?? 0, sector: sector ? SECTOR_LABELS[sector] : null } : null,
    matchedOpenJobs: role === 'market' ? matchedJobs(shared.snapshot, regionCbsa, metro.cbsa) : null,
    claims: c ? { state: c.state, last4: c.last4, change: c.change } : null,
  }
}

async function orgWeek(institutionId: string, now: Date): Promise<OrgWeek> {
  const a = new Date(now.getTime() - 7 * DAY)
  const b = new Date(now.getTime() - 14 * DAY)
  const [signups7, signupsPrev7] = await Promise.all([
    prisma.institutionMember.count({ where: { institutionId, createdAt: { gte: a } } }),
    prisma.institutionMember.count({ where: { institutionId, createdAt: { gte: b, lt: a } } }),
  ])
  return { signups7, signupsPrev7 }
}

type Org = { id: string; slug: string; name: string; programBrandName: string | null; orgType: string; profile: Prisma.JsonValue; enabledFeatures: Prisma.JsonValue }

async function emailFor(org: Org, shared: Shared): Promise<WeeklyEmail | null> {
  const m = await orgMarkets(org)
  if (!m.region && !m.tracked.length) return null
  const metros = await Promise.all([
    ...(m.region ? [metroWeek(m.region, 'region', m.region.cbsa, shared)] : []),
    ...m.tracked.map((t) => metroWeek(t, 'market', m.region?.cbsa ?? null, shared)),
  ])
  return buildWeeklyEmail(org.programBrandName ?? org.name, metros, await orgWeek(org.id, shared.now))
}

async function loadShared(orgs: Org[], now: Date): Promise<Shared> {
  const [snapshot, claims, history, markets] = await Promise.all([
    readBoardFigure<DemoSnapshot>('demo-louisville-talent').catch(() => null),
    readBoardFigure<ClaimsFigure>('ui-claims').catch(() => null),
    readBoardFigure<WeeklyHistory>('org-weekly-history').catch(() => null),
    Promise.all(orgs.map((o) => orgMarkets(o).catch(() => ({ region: null, tracked: [] as MetroStat[] })))),
  ])
  const states = [...new Set(markets.flatMap((x) => [...(x.region ? metroStates(x.region) : []), ...x.tracked.flatMap(metroStates)]))]
  return { now, snapshot, claims, history, notices: await loadNotices(states, now) }
}

async function send(org: Org, email: WeeklyEmail, to: { id: string; email: string }, preview: boolean): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://launchyournextchapter.com').replace(/\/$/, '')
  const target = orgAppUrl(org.slug, 'workforce', email.decision.path)
  const buttonHref = buildEmailClickUrl(appUrl, to.id, weeklyEmailKey(org.id, email.decision.kind), target)
  const settingsHref = orgAppUrl(org.slug, 'workforce', '/admin#monday-email')
  const resend = createResend(process.env.RESEND_API_KEY)
  const r = await resend.emails.send({
    from: FROM,
    to: to.email,
    subject: preview ? `Preview: ${email.subject}` : email.subject,
    react: OrgWeeklyEmail({ orgName: org.programBrandName ?? org.name, email, buttonHref, settingsHref, preview }),
  })
  if (r.error) {
    console.error('[org-weekly-email] send failed', org.slug, r.error)
    return false
  }
  captureServerEvent(to.id, 'org_weekly_email_sent', {
    orgId: org.id,
    orgSlug: org.slug,
    preview,
    decision: email.decision.kind,
    changes: email.changes.map((c) => c.kind),
    quiet: email.quiet,
  })
  return true
}

const orgSelect = { id: true, slug: true, name: true, programBrandName: true, orgType: true, profile: true, enabledFeatures: true } as const

/** The Monday run: every economic development organization with the email on, to its admins. Skips a week with nothing to say. */
export async function sendOrgWeeklyEmails(now = new Date()): Promise<{ orgs: number; sent: number; quiet: number; skipped: number }> {
  const orgs = await prisma.institution.findMany({
    where: { orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: { path: ['weeklyEmail'], equals: true } },
    select: { ...orgSelect, users: { where: { role: 'INSTITUTION_ADMIN', acceptedAt: { not: null }, revokedAt: null }, select: { id: true, userId: true, invitedEmail: true } } },
    take: 200,
  })
  const summary = { orgs: orgs.length, sent: 0, quiet: 0, skipped: 0 }
  const shared = await loadShared(orgs, now)
  // This week's degree-job counts, so next Monday can say what moved. Written once a run, even when no organization has the email on.
  if (shared.snapshot) {
    const degree: Record<string, number> = {}
    for (const m of ALL_METROS) {
      const t = shared.snapshot.tracking.find((x) => x.key === m.key)
      if (t) degree[m.cbsa] = t.degree
    }
    await writeBoardFigure('org-weekly-history', withWeek(shared.history, { weekOf: weekOf(now), degree })).catch((e) => console.error('[org-weekly-email] history', e))
  }
  for (const org of orgs) {
    try {
      const email = await emailFor(org, shared)
      if (!email) { summary.skipped++; continue }
      if (email.quiet) { summary.quiet++; continue }
      for (const u of org.users) {
        if (!u.invitedEmail) continue
        if (await send(org, email, { id: u.userId ?? u.id, email: u.invitedEmail }, false)) summary.sent++
      }
    } catch (e) {
      summary.skipped++
      console.error('[org-weekly-email] failed for', org.slug, e)
    }
  }
  return summary
}

/** "Send me a preview now": this week's email, to the admin who asked, even in a quiet week. */
export async function sendOrgWeeklyPreview(institutionId: string, to: { id: string; email: string }): Promise<{ ok: true; email: WeeklyEmail } | { ok: false; reason: string }> {
  const org = await prisma.institution.findUnique({ where: { id: institutionId }, select: orgSelect })
  if (!org) return { ok: false, reason: 'Organization not found.' }
  const shared = await loadShared([org], new Date())
  const email = await emailFor(org, shared)
  if (!email) return { ok: false, reason: 'Set your region first (Talent Hub › Kept in region), so the email knows which numbers to watch.' }
  if (!(await send(org, email, to, true))) return { ok: false, reason: 'The email could not be sent just now. Try again in a minute.' }
  return { ok: true, email }
}
