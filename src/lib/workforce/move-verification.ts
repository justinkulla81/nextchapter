// Outcomes and move verification for a talent-attraction organization (owner, 2026-12-21; One Louisville's Kentucky Talent
// Recruitment Grant pays for recruited households, and the state will want proof). Pure: the rules, the links, the email text
// and the counting, so each is unit-tested; move-verification-data.ts does the reads and writes.
//
// Who is asked: a person linked to the organization who lived outside its region at sign-up and said they plan to move (or might).
// They get up to three check-ins, 30, 90 and 180 days after sign-up, from the organization's own name: "Did you move?" and "Did you
// take a job?", one click each, then a page that asks for the new ZIP and county (so a move is confirmed by address), the employer
// (optional), the start month, and whether the organization may confirm the job with that employer. Check-ins stop after "Not
// moving" or two unanswered in a row.
//
// Counting: a household is recruited when it lived outside the region at sign-up, moved (address in the region) and took a job in
// the region (self-reported or employer-confirmed). The levels are always shown separately; which one counts as "recruited" is
// set per organization (the state's proof rule is not known yet), default address-confirmed move + a job in the region.

import { REPORT_MIN_CELL, reportCountText } from '@/lib/privacy/reporting'
import { countyKey } from '@/lib/warn/region-export-rules'

const DAY = 86_400_000

/** Days after sign-up for each check-in. */
export const MOVER_STEPS = [30, 90, 180] as const
export type MoverStep = (typeof MOVER_STEPS)[number]
/** A check-in is sent only while it is fresh: a person found late does not get a stale 30-day check-in at day 80. */
export const MOVER_FRESH_DAYS = 21

export const MOVED_ANSWERS = [
  { key: 'yes', label: 'Yes' },
  { key: 'not_yet', label: 'Not yet' },
  { key: 'not_moving', label: 'Not moving' },
] as const
export const JOB_ANSWERS = [
  { key: 'region', label: 'Yes, in the region' },
  { key: 'elsewhere', label: 'Yes, elsewhere' },
  { key: 'not_yet', label: 'Not yet' },
] as const
export const EMPLOYER_ANSWERS = [
  { key: 'yes', label: 'Yes' },
  { key: 'no', label: 'No' },
  { key: 'not_sure', label: 'Not sure' },
] as const
export type MovedAnswer = (typeof MOVED_ANSWERS)[number]['key']
export type JobAnswer = (typeof JOB_ANSWERS)[number]['key']
export type EmployerAnswer = (typeof EMPLOYER_ANSWERS)[number]['key']
export type EmployerStatus = 'REQUESTED' | 'YES' | 'NO' | 'NOT_SURE'

export const isMovedAnswer = (v: unknown): v is MovedAnswer => MOVED_ANSWERS.some((a) => a.key === v)
export const isJobAnswer = (v: unknown): v is JobAnswer => JOB_ANSWERS.some((a) => a.key === v)
export const isEmployerAnswer = (v: unknown): v is EmployerAnswer => EMPLOYER_ANSWERS.some((a) => a.key === v)
export const employerStatusOf = (a: EmployerAnswer): Exclude<EmployerStatus, 'REQUESTED'> => (a === 'yes' ? 'YES' : a === 'no' ? 'NO' : 'NOT_SURE')

// ── Settings ────────────────────────────────────────────────────────────

/** Which level counts as a recruited household. All levels are always shown; this picks the one the headline counts. */
export const RECRUITED_RULES = [
  { key: 'address_job', label: 'Address-confirmed move + a job in the region', short: 'Address + job' },
  { key: 'self_job', label: 'Self-reported move + a job in the region', short: 'Self-reported' },
  { key: 'address_employer', label: 'Address-confirmed move + an employer-confirmed hire', short: 'Employer-confirmed' },
] as const
export type RecruitedRule = (typeof RECRUITED_RULES)[number]['key']
export const DEFAULT_RECRUITED_RULE: RecruitedRule = 'address_job'
export const isRecruitedRule = (v: unknown): v is RecruitedRule => RECRUITED_RULES.some((r) => r.key === v)

export interface MoveSettings {
  /** Whether check-ins are sent. */
  on: boolean
  recruited: RecruitedRule
}

/**
 * The organization's settings (enabledFeatures.moveVerification). Check-ins are on by default for economic development
 * organizations and chambers (the ones that run talent attraction) and off for everyone else until staff turn them on.
 */
export function moveSettingsFrom(enabledFeatures: unknown, orgType: string | null | undefined): MoveSettings {
  const raw = (enabledFeatures as { moveVerification?: { on?: unknown; recruited?: unknown } } | null)?.moveVerification ?? {}
  const byDefault = orgType === 'ECONOMIC_DEVELOPMENT' || orgType === 'CHAMBER'
  return { on: typeof raw.on === 'boolean' ? raw.on : byDefault, recruited: isRecruitedRule(raw.recruited) ? raw.recruited : DEFAULT_RECRUITED_RULE }
}

// ── The region ──────────────────────────────────────────────────────────

/** A county of the region, for the answer page's picker and the in-region check. */
export interface MoveRegionCounty { state: string; key: string; name: string; fips?: string }
export interface MoveRegion { name: string; counties: MoveRegionCounty[]; states: string[] }

/** The value the county picker posts: "KY:jefferson". */
export const countyValue = (c: Pick<MoveRegionCounty, 'state' | 'key'>) => `${c.state}:${c.key}`

/**
 * Whether a person lives in the region: by county FIPS when the region lists FIPS and the city resolved to one, else by state when
 * the state is not one of the region's (outside for sure). Null when it cannot be told (no place given, or a region state whose
 * county is unknown): such a person is not asked.
 */
export function livesInRegion(region: MoveRegion, place: { state: string | null | undefined; fips: string | null | undefined }): boolean | null {
  const st = place.state?.trim().toUpperCase()
  if (!st) return null
  if (!region.states.includes(st)) return false
  if (place.fips && region.counties.some((c) => c.fips)) return region.counties.some((c) => c.fips === place.fips)
  return null
}

// ZIP prefixes (first three digits) by state, from the USPS ranges. Enough to check that a ZIP is in the state the county is in.
const ZIP3: [number, number, string][] = [
  [5, 5, 'NY'], [6, 9, 'PR'], [10, 27, 'MA'], [28, 29, 'RI'], [30, 38, 'NH'], [39, 49, 'ME'], [50, 59, 'VT'], [55, 55, 'MA'], [60, 69, 'CT'],
  [70, 89, 'NJ'], [100, 149, 'NY'], [150, 196, 'PA'], [197, 199, 'DE'], [200, 205, 'DC'], [201, 201, 'VA'], [206, 219, 'MD'], [220, 246, 'VA'],
  [247, 268, 'WV'], [270, 289, 'NC'], [290, 299, 'SC'], [300, 319, 'GA'], [320, 349, 'FL'], [350, 369, 'AL'], [370, 385, 'TN'], [386, 397, 'MS'],
  [398, 399, 'GA'], [400, 427, 'KY'], [430, 459, 'OH'], [460, 479, 'IN'], [480, 499, 'MI'], [500, 528, 'IA'], [530, 549, 'WI'], [550, 567, 'MN'],
  [569, 569, 'DC'], [570, 577, 'SD'], [580, 588, 'ND'], [590, 599, 'MT'], [600, 629, 'IL'], [630, 658, 'MO'], [660, 679, 'KS'], [680, 693, 'NE'],
  [700, 714, 'LA'], [716, 729, 'AR'], [730, 749, 'OK'], [750, 799, 'TX'], [800, 816, 'CO'], [820, 831, 'WY'], [832, 838, 'ID'], [840, 847, 'UT'],
  [850, 865, 'AZ'], [870, 884, 'NM'], [885, 885, 'TX'], [889, 898, 'NV'], [900, 961, 'CA'], [967, 968, 'HI'], [970, 979, 'OR'], [980, 994, 'WA'],
  [995, 999, 'AK'],
]

/** The state a five-digit ZIP belongs to, or null for a malformed or unknown one. The most specific range wins (201 is VA, not DC). */
export function zipState(zip: string | null | undefined): string | null {
  const z = (zip ?? '').trim()
  if (!/^\d{5}$/.test(z)) return null
  const p = Number(z.slice(0, 3))
  const hits = ZIP3.filter(([a, b]) => p >= a && p <= b).sort((x, y) => x[1] - x[0] - (y[1] - y[0]))
  return hits[0]?.[2] ?? null
}

/** Cleans a typed ZIP ("40202-1234", " 40202 ") to five digits, else null. */
export function cleanZip(raw: unknown): string | null {
  const m = typeof raw === 'string' ? /^\s*(\d{5})(?:-\d{4})?\s*$/.exec(raw) : null
  return m ? m[1] : null
}

/**
 * A move confirmed by address: a five-digit ZIP in the same state as the county picked, and that county is one of the region's.
 * A ZIP alone, or a county outside the region, is a self-reported move only.
 */
export function addressInRegion(region: MoveRegion, a: { zip: string | null; state: string | null; county: string | null }): boolean {
  if (!a.zip || !a.state || !a.county) return false
  const st = a.state.toUpperCase()
  if (zipState(a.zip) !== st) return false
  const key = countyKey(a.county)
  return region.counties.some((c) => c.state === st && c.key === key)
}

// ── Scheduling and stop rules ───────────────────────────────────────────

export interface StepRow {
  step: number
  status: string
  sentAt: Date | null
  answeredAt: Date | null
  moved: string | null
}

/** The check-ins to create for a person who signed up at `signupAt`: each step still fresh (not yet due, or due within the window). */
export function stepsToSchedule(signupAt: Date, now: Date): { step: MoverStep; dueAt: Date }[] {
  return MOVER_STEPS.map((step) => ({ step, dueAt: new Date(signupAt.getTime() + step * DAY) })).filter((s) => now.getTime() - s.dueAt.getTime() < MOVER_FRESH_DAYS * DAY)
}

export type StopReason = 'not_moving' | 'unanswered' | 'stale' | null

/**
 * Why a due check-in should not go out: the person said "Not moving" on any check-in; the last two check-ins sent were not
 * answered; or the check-in has been due longer than the fresh window (a missed run does not send it weeks late).
 */
export function stopReason(due: { step: number; dueAt: Date }, others: StepRow[], now: Date): StopReason {
  if (others.some((r) => r.moved === 'not_moving')) return 'not_moving'
  const earlierSent = others.filter((r) => r.step < due.step && r.sentAt).sort((a, b) => b.step - a.step)
  if (earlierSent.length >= 2 && !earlierSent[0].answeredAt && !earlierSent[1].answeredAt && !others.some((r) => r.answeredAt)) return 'unanswered'
  if (now.getTime() - due.dueAt.getTime() >= MOVER_FRESH_DAYS * DAY) return 'stale'
  return null
}

// ── Signed links ────────────────────────────────────────────────────────

export const MOVER_LINK_PURPOSE = 'mover-checkin'
export const EMPLOYER_LINK_PURPOSE = 'mover-employer-confirm'

/** The answer page for one check-in. `sig` is signLink(MOVER_LINK_PURPOSE, id). Answers are added as &moved= and &job=. */
export const moverAnswerUrl = (appUrl: string, slug: string, id: string, sig: string) => `${appUrl}/i/${slug}/move/${id}?sig=${encodeURIComponent(sig)}`
/** The employer's page for one confirmation. `sig` is signLink(EMPLOYER_LINK_PURPOSE, id, email). */
export const employerConfirmUrl = (appUrl: string, slug: string, id: string, sig: string) => `${appUrl}/i/${slug}/move/${id}/employer?sig=${encodeURIComponent(sig)}`

// ── Email text ──────────────────────────────────────────────────────────

const STEP_WORDS: Record<number, string> = { 30: 'a month', 90: 'three months', 180: 'six months' }

/** "2026-11" → "November 2026"; null for anything else. */
export function monthLabel(ym: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(ym ?? '')
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15)))
}

/** A typed start month ("2026-11" from a month input) kept only when it is a real month no later than a year from now. */
export function cleanStartMonth(raw: unknown, now: Date): string | null {
  if (typeof raw !== 'string' || !monthLabel(raw.trim())) return null
  const [y, m] = raw.trim().split('-').map(Number)
  const at = Date.UTC(y, m - 1, 1)
  if (at > now.getTime() + 366 * DAY || y < 2000) return null
  return raw.trim()
}

/** What the email and the page say about consent: the organization counts the answer, in total, in its report to the state. */
export const consentLine = (org: string) => `${org} counts these answers, in total, in its report to the state. No names are reported.`

/**
 * The check-in email, as sendCampaign templates: {{firstName}}, {{college}} (the organization) and {{link}} (the signed answer page)
 * are filled per person; the region name is filled here.
 */
export function moverEmail(step: number, regionName: string): { subject: string; body: string } {
  const where = `the ${regionName} area`
  return {
    subject: 'Did you make the move, {{firstName}}?',
    body: `Hi {{firstName}},

When you signed up with {{college}} you said you might move to ${where}. It has been about ${STEP_WORDS[step] ?? `${step} days`}, so a quick check-in. One click each:

Did you move to ${where}?
Yes: {{link}}&moved=yes
Not yet: {{link}}&moved=not_yet
Not moving: {{link}}&moved=not_moving

Did you take a job?
Yes, in the region: {{link}}&job=region
Yes, elsewhere: {{link}}&job=elsewhere
Not yet: {{link}}&job=not_yet

If you moved, the page asks for your new ZIP code and county so the move can be counted. You can change an answer any time from the same link.

{{college}} counts these answers, in total, in its report to the state. No names are reported.

{{college}}`,
  }
}

/** The employer confirmation email: one question, three one-click answers, nothing else asked of them. */
export function employerEmail(a: { org: string; firstName: string; month: string | null; link: string }): { subject: string; text: string } {
  const when = a.month ? ` on about ${a.month}` : ''
  return {
    subject: `Can you confirm ${a.firstName} started${when}?`,
    text: `Hello,

${a.firstName} told ${a.org} they started a job with you${when}, and agreed that ${a.org} may confirm it with you. One click:

Yes: ${a.link}&a=yes
No: ${a.link}&a=no
Not sure: ${a.link}&a=not_sure

${a.org} counts confirmed hires, in total, in its report to the state. No names are reported.

${a.org}`,
  }
}

// ── A person's status from their check-ins ──────────────────────────────

export interface MoverRow extends StepRow {
  id: string
  job: string | null
  employer: string | null
  memberCompanyId: string | null
  startMonth: string | null
  addressInRegion: boolean | null
  employerConsent: boolean
  employerStatus: string | null
  /** Who sent the employer confirmation: AUTO_SENDER, a staff address, or RESEND_PREFIX + a staff address after the one resend. */
  employerRequestedBy?: string | null
  dueAt: Date
}

export type MoverStage = 'waiting' | 'asked' | 'checked_in' | 'moved' | 'hired' | 'confirmed' | 'not_moving' | 'stopped'

export interface MoverStatus {
  moved: MovedAnswer | null
  job: JobAnswer | null
  addressConfirmed: boolean
  employer: string | null
  memberCompanyId: string | null
  startMonth: string | null
  employerConsent: boolean
  employerStatus: EmployerStatus | null
  /** Staff already used the one resend of the employer confirmation. */
  employerResent: boolean
  /** The check-in that holds the latest job answer (the one an employer confirmation is asked on). */
  jobRowId: string | null
  answeredAt: Date | null
  lastSentAt: Date | null
  nextDueAt: Date | null
  stage: MoverStage
}

/** One person's latest answers across their check-ins: the most recent answer to each question wins (answers can be changed). */
export function moverStatus(rows: MoverRow[]): MoverStatus {
  const answered = rows.filter((r) => r.answeredAt).sort((a, b) => a.answeredAt!.getTime() - b.answeredAt!.getTime())
  let moved: MovedAnswer | null = null
  let addressConfirmed = false
  let jobRow: MoverRow | null = null
  for (const r of answered) {
    if (isMovedAnswer(r.moved)) {
      moved = r.moved
      addressConfirmed = r.moved === 'yes' && !!r.addressInRegion
    }
    if (isJobAnswer(r.job)) jobRow = r
  }
  const job = jobRow && isJobAnswer(jobRow.job) ? jobRow.job : null
  const employerStatus = (jobRow?.employerStatus as EmployerStatus | null) ?? null
  const hiredInRegion = job === 'region' && employerStatus !== 'NO'
  const stopped = rows.some((r) => r.status === 'STOPPED') && !rows.some((r) => r.status === 'SCHEDULED')
  const asked = rows.some((r) => r.sentAt)
  const stage: MoverStage =
    moved === 'not_moving' ? 'not_moving'
      : hiredInRegion && employerStatus === 'YES' ? 'confirmed'
        : hiredInRegion ? 'hired'
          : moved === 'yes' ? 'moved'
            : answered.length ? 'checked_in'
              : stopped ? 'stopped'
                : asked ? 'asked'
                  : 'waiting'
  const sent = rows.filter((r) => r.sentAt).map((r) => r.sentAt!.getTime())
  const next = rows.filter((r) => r.status === 'SCHEDULED').map((r) => r.dueAt.getTime())
  return {
    moved, job, addressConfirmed,
    employer: jobRow?.employer ?? null, memberCompanyId: jobRow?.memberCompanyId ?? null, startMonth: jobRow?.startMonth ?? null,
    employerConsent: !!jobRow?.employerConsent, employerStatus, jobRowId: jobRow?.id ?? null,
    employerResent: !!jobRow?.employerRequestedBy?.startsWith(RESEND_PREFIX),
    answeredAt: answered.at(-1)?.answeredAt ?? null,
    lastSentAt: sent.length ? new Date(Math.max(...sent)) : null,
    nextDueAt: next.length ? new Date(Math.min(...next)) : null,
    stage,
  }
}

export const STAGE_LABELS: Record<MoverStage, string> = {
  waiting: 'Waiting for the first check-in',
  asked: 'Asked, no answer yet',
  checked_in: 'Checked in',
  moved: 'Moved',
  hired: 'Hired',
  confirmed: 'Hire confirmed',
  not_moving: 'Not moving',
  stopped: 'Stopped (no answers)',
}

// ── Counting ────────────────────────────────────────────────────────────

export interface MoveCounts {
  /** People asked (lived outside the region at sign-up and planned to move) with at least one check-in sent. */
  asked: number
  answered: number
  /** Said they moved to the region. */
  movedSelf: number
  /** Moved, and the new ZIP and county are in the region. */
  movedAddress: number
  /** Said they took a job in the region (an employer's "No" takes it out). */
  hiredSelf: number
  /** The employer confirmed the hire. */
  hiredEmployer: number
  /** Recruited households under the organization's rule. */
  recruited: number
  /** Of `recruited`: remote workers who moved and kept their job (newcomer welcome remote track). */
  recruitedRemote?: number
}

/** Whether one person counts as a recruited household under the rule. Living outside the region at sign-up is why they have rows. */
export function isRecruited(s: MoverStatus, rule: RecruitedRule): boolean {
  const jobInRegion = s.job === 'region' && s.employerStatus !== 'NO'
  switch (rule) {
    case 'self_job': return s.moved === 'yes' && jobInRegion
    case 'address_job': return s.moved === 'yes' && s.addressConfirmed && jobInRegion
    case 'address_employer': return s.moved === 'yes' && s.addressConfirmed && s.job === 'region' && s.employerStatus === 'YES'
  }
}

export function countMoves(people: MoverStatus[], rule: RecruitedRule): MoveCounts {
  const moved = people.filter((p) => p.moved === 'yes')
  const hired = people.filter((p) => p.job === 'region' && p.employerStatus !== 'NO')
  return {
    asked: people.filter((p) => p.lastSentAt).length,
    answered: people.filter((p) => p.answeredAt).length,
    movedSelf: moved.length,
    movedAddress: moved.filter((p) => p.addressConfirmed).length,
    hiredSelf: hired.length,
    hiredEmployer: hired.filter((p) => p.employerStatus === 'YES').length,
    recruited: people.filter((p) => isRecruited(p, rule)).length,
  }
}

export interface MoveLine { key: keyof MoveCounts; label: string; note: string; text: string; value: number | null }

/**
 * The levels as report lines, never blended: each its own count, each under the privacy rule (counts under 10 are not shown)
 * unless `staff` (the organization's own staff view, which shows exact counts).
 */
export function moveLines(c: MoveCounts, rule: RecruitedRule, staff = false): MoveLine[] {
  const ruleLabel = RECRUITED_RULES.find((r) => r.key === rule)!.label
  const show = (n: number) => (staff ? { text: n.toLocaleString('en-US'), value: n } : { text: reportCountText(n), value: n === 0 || n >= REPORT_MIN_CELL ? n : null })
  const line = (key: keyof MoveCounts, label: string, note: string): MoveLine => ({ key, label, note, ...show(c[key] ?? 0) })
  return [
    line('recruited', 'Recruited households', `Lived outside the region at sign-up. Counted as: ${ruleLabel.toLowerCase()}.${c.recruitedRemote ? ' Includes remote workers who moved and kept their job.' : ''}`),
    line('movedSelf', 'Moved to the region (self-reported)', 'Said yes to "Did you move?" on a check-in.'),
    line('movedAddress', 'Moved to the region (address confirmed)', 'Gave a new ZIP code and county in the region.'),
    line('hiredSelf', 'Took a job in the region (self-reported)', 'Said they took a job in the region.'),
    line('hiredEmployer', 'Hire confirmed by the employer', 'The employer answered yes. Asked only with the person’s agreement.'),
  ]
}

/**
 * Why the employer confirmation cannot go out (null when it can). It goes out by itself, once, when the person answers that they
 * took a job in the region, named a member company and agreed to have it confirmed (owner, 2026-12-21: automatic, not a staff click).
 */
export function employerAskBlock(s: Pick<MoverStatus, 'job' | 'employer' | 'employerConsent' | 'employerStatus' | 'memberCompanyId'>, contactEmail: string | null): string | null {
  if (s.job !== 'region') return 'They have not reported a job in the region.'
  if (!s.employer) return 'They did not name their employer.'
  if (!s.employerConsent) return 'They did not agree to have it confirmed with their employer.'
  if (!s.memberCompanyId) return 'The employer is not one of your member companies.'
  if (!contactEmail) return 'The member company has no contact email. Add one in Companies.'
  if (s.employerStatus === 'REQUESTED') return 'Already asked. Waiting for the employer.'
  if (s.employerStatus === 'YES' || s.employerStatus === 'NO' || s.employerStatus === 'NOT_SURE') return 'The employer already answered.'
  return null
}

/** requestedBy on a confirmation sent automatically, and the prefix that marks the one staff resend. */
export const AUTO_SENDER = 'system:auto'
export const RESEND_PREFIX = 'resend:'

/**
 * The staff button: "Resend", once, while the employer has not answered. It also sends the first email when the automatic one
 * could not go out (no contact yet, or the answer came before the email was automatic); null when it can be used.
 */
export function employerResendBlock(s: Pick<MoverStatus, 'job' | 'employer' | 'employerConsent' | 'employerStatus' | 'memberCompanyId' | 'employerResent'>, contactEmail: string | null): string | null {
  if (s.employerStatus === 'REQUESTED') {
    if (s.employerResent) return 'Already resent once. Waiting for the employer.'
    return contactEmail ? null : 'The member company has no contact email. Add one in Companies.'
  }
  return employerAskBlock(s, contactEmail)
}
