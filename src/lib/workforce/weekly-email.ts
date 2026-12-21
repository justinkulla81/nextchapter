// The Monday "what changed" email for an economic development organization (owner, 2026-12-21): the three numbers that changed
// most in its region and the markets it tracks over the past week, each with why, and one suggested decision with one button.
// Pure: what the loader gathered goes in, the email's content comes out. The reads and the send are in ./weekly-email-data.ts.

import { claimsChangeText } from './ui-claims'

export interface MetroWeek {
  cbsa: string
  /** Short name: "Louisville", "Dallas". */
  name: string
  role: 'region' | 'market'
  /** Live degree openings on our board in the metro now and at last week's send (null where we do not count them). */
  degreeOpen: number | null
  degreeOpenPrev: number | null
  /** Workers in WARN layoff notices filed in the last 7 days, and in the 7 days before. */
  layoffWorkers7: number
  layoffWorkersPrev7: number
  layoffNotices7: number
  /** The largest layoff of the last 7 days, with its sector when the state publishes one. */
  topLayoff: { employer: string; workers: number; sector: string | null } | null
  /** Markets only: the region's open degree jobs in the occupations this market's laid-off workers held (null when not matched). */
  matchedOpenJobs: number | null
  /** Initial unemployment claims in the metro's main state, last 4 weeks against a year ago. */
  claims: { state: string; last4: number; change: number | null } | null
}

export interface OrgWeek {
  /** People who signed up with the organization in the last 7 days, and the 7 before. */
  signups7: number
  signupsPrev7: number
}

/** The largest layoff of the week in an industry the organization tracks (./industries.ts), at or above its to-do size. */
export interface IndustryWeek {
  eventId: string
  employer: string
  workers: number
  /** "Columbus, OH" */
  place: string
  /** "finance and insurance" */
  industry: string
  /** The region's open jobs in the occupations the industry employs most. */
  matchedOpenJobs: number
}

export type ChangeKind = 'degree_jobs' | 'layoffs' | 'claims' | 'signups'

export interface Change {
  kind: ChangeKind
  cbsa: string | null
  /** The figure as it reads in the email: "2,140 open degree jobs in Louisville". */
  figure: string
  /** The change: "up 85 from last week". */
  delta: string
  /** Why it matters, one sentence. */
  why: string
  /** How much it moved, for ranking: relative change, damped for small bases. */
  score: number
}

export type DecisionKind = 'industry_layoff' | 'recruit_market' | 'region_layoff' | 'claims_market' | 'grow_signups' | 'share_jobs' | 'open_portal'

export interface Decision {
  kind: DecisionKind
  /** The suggestion: "Dallas layoffs doubled; 41 of your open jobs fit them". */
  text: string
  /** The button: "Share the 41 jobs with Dallas". */
  button: string
  /** Portal path under the organization's base, with its query. */
  path: string
}

export interface WeeklyEmail {
  subject: string
  preheader: string
  headline: string
  changes: Change[]
  decision: Decision
  /** True when nothing moved enough to report: the cron skips it; a preview still shows it. */
  quiet: boolean
}

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`

/** Relative change damped for small bases, so 2 → 4 does not outrank 400 → 700. */
export function changeScore(now: number, prev: number, floor = 20): number {
  const diff = now - prev
  if (diff === 0) return 0
  return Math.abs(diff) / Math.max(prev, floor)
}

function deltaText(now: number, prev: number, unit = ''): string {
  if (prev === 0 && now > 0) return 'none the week before'
  if (now === prev) return 'the same as last week'
  if (prev > 0 && now >= prev * 2) return `${now >= prev * 3 ? `${Math.floor(now / prev)}x` : 'doubled'} from ${n0(prev)}${unit} last week`
  const d = now - prev
  return `${d > 0 ? 'up' : 'down'} ${n0(Math.abs(d))} from last week`
}

/** Every change worth reporting, largest first. */
export function weeklyChanges(metros: MetroWeek[], org: OrgWeek | null): Change[] {
  const out: Change[] = []
  for (const m of metros) {
    if (m.degreeOpen != null && m.degreeOpenPrev != null && m.degreeOpen !== m.degreeOpenPrev) {
      const up = m.degreeOpen > m.degreeOpenPrev
      out.push({
        kind: 'degree_jobs',
        cbsa: m.cbsa,
        figure: `${n0(m.degreeOpen)} open degree jobs in ${m.name}`,
        delta: deltaText(m.degreeOpen, m.degreeOpenPrev),
        why:
          m.role === 'region'
            ? up
              ? 'More roles to put in front of the people you are recruiting.'
              : 'Fewer roles to offer this week; your member employers may be slowing hiring.'
            : up
              ? `${m.name} employers are hiring more of the people you want to attract.`
              : `${m.name} is hiring less, so its degree workers may be more open to a move.`,
        // Openings move a little every week: count a 1% move as small.
        score: changeScore(m.degreeOpen, m.degreeOpenPrev, 200) * 0.8,
      })
    }
    if (m.layoffWorkers7 > 0 || m.layoffWorkersPrev7 > 0) {
      if (m.layoffWorkers7 === m.layoffWorkersPrev7) continue
      const sector = m.topLayoff?.sector ? ` ${m.topLayoff.sector.toLowerCase()}` : ''
      out.push({
        kind: 'layoffs',
        cbsa: m.cbsa,
        figure: `${plural(m.layoffWorkers7, 'worker', 'workers')} in new layoff notices in ${m.name}`,
        delta: deltaText(m.layoffWorkers7, m.layoffWorkersPrev7),
        why:
          m.role === 'region'
            ? m.topLayoff
              ? `The largest is ${m.topLayoff.employer} (${n0(m.topLayoff.workers)}). Help these people find work here before they leave.`
              : 'Fewer local layoffs filed this week.'
            : m.layoffWorkers7 > m.layoffWorkersPrev7
              ? `Laid-off${sector} workers in ${m.name} are the easiest people to recruit this month${m.matchedOpenJobs ? `: ${plural(m.matchedOpenJobs, 'of your open jobs fits', 'of your open jobs fit')} what they did` : ''}.`
              : `Fewer layoffs in ${m.name} this week.`,
        score: changeScore(m.layoffWorkers7, m.layoffWorkersPrev7, 25) * (m.role === 'market' ? 1.1 : 1),
      })
    }
  }
  // Claims are a four-week figure: report a state once (the first metro that names it), and only a clear move.
  const seen = new Set<string>()
  for (const m of metros) {
    const c = m.claims
    if (!c || c.change == null || seen.has(c.state)) continue
    seen.add(c.state)
    if (Math.abs(c.change) < 0.1) continue
    out.push({
      kind: 'claims',
      cbsa: m.cbsa,
      figure: `${n0(c.last4)} new unemployment claims in ${c.state} over 4 weeks`,
      delta: claimsChangeText(c.change),
      why: c.change > 0 ? `Claims usually rise before layoff notices are filed: watch ${m.name}.` : `Fewer people in ${c.state} are filing for unemployment than a year ago.`,
      score: Math.abs(c.change) * 0.6,
    })
  }
  if (org && (org.signups7 > 0 || org.signupsPrev7 > 0) && org.signups7 !== org.signupsPrev7) {
    out.push({
      kind: 'signups',
      cbsa: null,
      figure: `${plural(org.signups7, 'person', 'people')} signed up with you`,
      delta: deltaText(org.signups7, org.signupsPrev7),
      why: org.signups7 > org.signupsPrev7 ? 'What you shared last week is working.' : 'Fewer people found you this week; a share from a member company helps.',
      score: changeScore(org.signups7, org.signupsPrev7, 5),
    })
  }
  return out.sort((a, b) => b.score - a.score)
}

/** The decision for a tracked industry's layoff: send its kit. */
function industryDecision(i: IndustryWeek): Decision {
  return {
    kind: 'industry_layoff',
    text: `${i.employer} cut ${plural(i.workers, 'worker', 'workers')} in ${i.place} (${i.industry})${i.matchedOpenJobs ? `, and ${plural(i.matchedOpenJobs, 'of your open jobs fits', 'of your open jobs fit')} the work they did` : ''}. Its landing page, campaign link and drafted posts are ready.`,
    button: 'Open the kit',
    path: `/hub/industries?event=${encodeURIComponent(i.eventId)}`,
  }
}

/**
 * The one suggested decision, by priority: a layoff in a tracked industry that fits the region's jobs, a tracked market's layoffs
 * that fit them, local layoffs, a tracked industry's layoff with no fit yet, then the rest.
 */
export function pickDecision(metros: MetroWeek[], org: OrgWeek | null, industry: IndustryWeek | null = null): Decision {
  if (industry && industry.matchedOpenJobs > 0) return industryDecision(industry)
  const rising = (m: MetroWeek) => m.layoffWorkers7 >= 25 && m.layoffWorkers7 >= Math.max(1, m.layoffWorkersPrev7) * 1.5
  const market = metros
    .filter((m) => m.role === 'market' && rising(m) && (m.matchedOpenJobs ?? 0) > 0)
    .sort((a, b) => b.layoffWorkers7 - a.layoffWorkers7)[0]
  if (market) {
    const jobs = market.matchedOpenJobs as number
    const how = market.layoffWorkersPrev7 > 0 && market.layoffWorkers7 >= market.layoffWorkersPrev7 * 2 ? 'doubled' : `reached ${n0(market.layoffWorkers7)} workers`
    const sector = market.topLayoff?.sector ? ` ${market.topLayoff.sector.toLowerCase()}` : ''
    return {
      kind: 'recruit_market',
      text: `${market.name}${sector} layoffs ${how} this week, and ${plural(jobs, 'of your open jobs fits', 'of your open jobs fit')} the work they did. Put those jobs in front of them.`,
      button: `Share ${n0(jobs)} jobs with ${market.name}`,
      path: `/hub/regionjobs?market=${market.cbsa}`,
    }
  }
  const region = metros.find((m) => m.role === 'region' && rising(m) && m.topLayoff)
  if (region?.topLayoff) {
    return {
      kind: 'region_layoff',
      text: `${region.topLayoff.employer} filed a layoff of ${plural(region.topLayoff.workers, 'worker', 'workers')}. Give its people seats so they find work in ${region.name}.`,
      button: 'Give seats for this layoff',
      path: '/hub/layoffs',
    }
  }
  if (industry) return industryDecision(industry)
  const claims = metros.find((m) => m.role === 'market' && m.claims?.change != null && m.claims.change >= 0.15 && (m.matchedOpenJobs ?? 0) > 0)
  if (claims) {
    return {
      kind: 'claims_market',
      text: `Unemployment claims in ${claims.claims!.state} are ${claimsChangeText(claims.claims!.change)}, and ${plural(claims.matchedOpenJobs!, 'of your open jobs fits', 'of your open jobs fit')} ${claims.name}'s laid-off workers.`,
      button: `Share ${n0(claims.matchedOpenJobs!)} jobs with ${claims.name}`,
      path: `/hub/regionjobs?market=${claims.cbsa}`,
    }
  }
  if (org && org.signupsPrev7 >= 3 && org.signups7 < org.signupsPrev7) {
    return {
      kind: 'grow_signups',
      text: `Sign-ups fell from ${n0(org.signupsPrev7)} to ${n0(org.signups7)}. Ask a member company to share your sign-up page with its people.`,
      button: 'Open your member companies',
      path: '/hub/companies',
    }
  }
  const region0 = metros.find((m) => m.role === 'region')
  if (region0?.degreeOpen != null && region0.degreeOpenPrev != null && region0.degreeOpen > region0.degreeOpenPrev) {
    return {
      kind: 'share_jobs',
      text: `${n0(region0.degreeOpen - region0.degreeOpenPrev)} more degree jobs are open in ${region0.name} than last week. Send them to your partners.`,
      button: `See the jobs in ${region0.name}`,
      path: '/hub/regionjobs',
    }
  }
  return { kind: 'open_portal', text: 'A quiet week. See where your region stands against the markets you track.', button: 'Open your portal', path: '/hub' }
}

export function buildWeeklyEmail(orgName: string, metros: MetroWeek[], org: OrgWeek | null, industry: IndustryWeek | null = null): WeeklyEmail {
  const all = weeklyChanges(metros, org)
  const changes = all.slice(0, 3)
  const decision = pickDecision(metros, org, industry)
  // A tracked industry's layoff is worth the email on its own, even in a week when no figure moved.
  const quiet = changes.length === 0 && decision.kind !== 'industry_layoff'
  const top = changes[0]
  const lead = top ? { headline: `${top.figure}, ${top.delta}`, subject: top.figure } : industry ? { headline: `${industry.employer} cut ${plural(industry.workers, 'worker', 'workers')} in ${industry.place}`, subject: `a ${industry.industry} layoff in ${industry.place}` } : null
  const headline = quiet || !lead ? 'A quiet week in your markets' : lead.headline
  return {
    subject: quiet || !lead ? `${orgName}: a quiet week` : `${orgName} this week: ${lead.subject}`,
    preheader: decision.text,
    headline,
    changes,
    decision,
    quiet,
  }
}

/** Is the email on for this organization (Institution.enabledFeatures.weeklyEmail)? Off unless an admin turned it on. */
export const weeklyEmailOn = (enabledFeatures: unknown) => (enabledFeatures as { weeklyEmail?: unknown } | null)?.weeklyEmail === true

/** Monday's date (UTC) for the week a date falls in: the history key. */
export function weekOf(d: Date): string {
  const day = d.getUTCDay()
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((day + 6) % 7)))
  return monday.toISOString().slice(0, 10)
}

export interface WeeklyHistory {
  weeks: { weekOf: string; degree: Record<string, number> }[]
}

/** The newest entry from an earlier week, for last week's figures. */
export function previousWeek(h: WeeklyHistory | null, thisWeek: string): WeeklyHistory['weeks'][number] | null {
  return (h?.weeks ?? []).filter((w) => w.weekOf < thisWeek).sort((a, b) => b.weekOf.localeCompare(a.weekOf))[0] ?? null
}

/** This week's entry added (replacing one for the same week), the last 12 weeks kept. */
export function withWeek(h: WeeklyHistory | null, entry: WeeklyHistory['weeks'][number]): WeeklyHistory {
  const weeks = [...(h?.weeks ?? []).filter((w) => w.weekOf !== entry.weekOf), entry].sort((a, b) => a.weekOf.localeCompare(b.weekOf)).slice(-12)
  return { weeks }
}

/** The PostHog email key a tracked link carries: "org-weekly:<orgId>:<decision>". */
export const weeklyEmailKey = (orgId: string, decision: DecisionKind | 'change') => `org-weekly:${orgId}:${decision}`

export function readWeeklyEmailKey(key: string): { orgId: string; decision: string } | null {
  const m = key.match(/^org-weekly:([^:]+):([a-z_]+)$/)
  return m ? { orgId: m[1], decision: m[2] } : null
}
