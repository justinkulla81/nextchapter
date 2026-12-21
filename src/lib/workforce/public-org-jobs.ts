// Jobs an organization (or one of its member employers) posts to the public board, pure parts. No database here.
//
// An organization's job goes one of two places:
//   - its group only (institutionScopeId = the organization), as before;
//   - the public board: no institutionScopeId, source 'employer', so the public allowlist (PUBLIC_JOB_STATIC_SQL and isPublicJob in
//     src/lib/jobs/public-job-page.ts) takes it once NextChapter approves it. It then shows on the public job board, the city's jobs page
//     and its own job page, marked "Posted through <organization>", and still reaches the group (the group sees the open board).
// Either way postedThroughInstitutionId names the organization, so its own lists and the badge find it.
//
// The public allowlist's rules a hand-posted job can miss are checked here first (publicBlocked), so the person posting is told what
// to add instead of the job silently never appearing.

import { PUBLIC_JOB_MIN_DESCRIPTION, PUBLIC_JOB_VERIFIED_DAYS } from '@/lib/jobs/public-job-page'

const DAY_MS = 86_400_000

/** A public job is confirmed open every 30 days (expiresAt) and must be confirmed within PUBLIC_JOB_VERIFIED_DAYS to stay listed. */
export const PUBLIC_JOB_DAYS = 30
/** Ask the poster to confirm the job is still open this many days after the last confirmation (the board hides it at 14). */
export const CONFIRM_AFTER_DAYS = 10

/** Employment types the form offers (five, so a dropdown). Stored in ExclusiveJobPosting.employmentType. */
export const EMPLOYMENT_TYPES = [
  { key: 'full_time', label: 'Full-time' },
  { key: 'part_time', label: 'Part-time' },
  { key: 'contract', label: 'Contract' },
  { key: 'temporary', label: 'Temporary' },
  { key: 'internship', label: 'Internship' },
] as const
export const EMPLOYMENT_TYPE_KEYS: string[] = EMPLOYMENT_TYPES.map((t) => t.key)

// The same internship rule as PUBLIC_JOB_STATIC_SQL (type or title), so the form never promises what the board refuses.
const INTERN_TYPES = new Set(['internship', 'co_op', 'coop'])
const INTERN_TITLE = /\b(intern|interns|internships?|student trainee)\b/i

export type OrgSettings = { orgType?: string | null; enabledFeatures?: unknown }

/**
 * Whether a new job goes on the public board unless the poster says otherwise. An economic development organization's point is the
 * region's board, so it is on for them; everyone else's jobs stay with their group unless they turn it on. Stored as
 * Institution.enabledFeatures.publicJobsDefault.
 */
export function publicJobsDefault(org: OrgSettings): boolean {
  const v = (org.enabledFeatures as { publicJobsDefault?: unknown } | null | undefined)?.publicJobsDefault
  if (typeof v === 'boolean') return v
  return org.orgType === 'ECONOMIC_DEVELOPMENT'
}

/** The badge on the public job page and in the organization's lists. */
export const postedThroughLabel = (orgName: string) => `Posted through ${orgName}`

/**
 * Why a job cannot go on the public board, in words that say what to do, or null when it can. The group-only route has none of these
 * rules.
 */
export function publicBlocked(p: { title: string; description: string | null; state: string | null; employmentType: string | null }): string | null {
  if (INTERN_TYPES.has(p.employmentType ?? '') || INTERN_TITLE.test(p.title)) return 'The public board does not list internships yet. Untick “Show on the public board” and your group still sees it.'
  if (!p.state) return 'Add the state (two letters, like KY), so the job shows on its city’s page.'
  if ((p.description ?? '').trim().length < PUBLIC_JOB_MIN_DESCRIPTION) return `Add a description of at least ${PUBLIC_JOB_MIN_DESCRIPTION} characters (what the job does, who it suits). The public board lists only jobs that say what they are.`
  return null
}

/**
 * The apply link: the posting's web address, or an email address people apply to. An email becomes a mailto link with the job in the
 * subject; `ref` (a few characters) keeps the link unique, because each posting needs its own (ExclusiveJobPosting.url is unique).
 */
export function applyLink(raw: string, title: string, ref: string): { url: string; contactEmail: string | null } | { error: string } {
  const s = raw.trim()
  if (!s) return { error: 'Add where people apply: a link to the posting, or an email address.' }
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(s)) {
    const email = s.toLowerCase()
    return { url: `mailto:${email}?subject=${encodeURIComponent(`Application: ${title} (ref ${ref})`)}`, contactEmail: email }
  }
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocol')
    return { url: u.toString(), contactEmail: null }
  } catch {
    return { error: 'Use a link that starts with https://, or an email address.' }
  }
}

/** A pay figure as typed ("$95,000", "95000", "22.50"): a number, null when empty, NaN when it is not a number. */
export function payNumber(raw: string): number | null {
  const s = raw.replace(/[$,\s]/g, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : NaN
}

/** Pay under 1,000 is an hourly rate; otherwise a year. */
export const payPeriodOf = (min: number | null, max: number | null): 'hour' | 'year' | null => {
  const n = min ?? max
  if (n === null) return null
  return n < 1000 ? 'hour' : 'year'
}

/** Two-letter state, or null when it is not one. */
export function stateCode(raw: string, known: Record<string, string>): string | null {
  const s = raw.trim().toUpperCase()
  if (known[s]) return s
  const byName = Object.entries(known).find(([, name]) => name.toUpperCase() === s)
  return byName ? byName[0] : null
}

/** The key that says two listings are the same job: the company, the title and the city, case and punctuation aside. */
export function sameJobKey(company: string, title: string, city: string | null): string {
  const norm = (x: string | null) => (x ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()
  return `${norm(company)}|${norm(title)}|${norm(city)}`
}

export type OrgJobInput = {
  title: string
  companyName: string
  companyId: string | null
  city: string | null
  state: string | null
  remote: boolean
  url: string
  contactEmail: string | null
  description: string | null
  salaryMin: number | null
  salaryMax: number | null
  employmentType: string | null
}

/**
 * The row for a job an organization's staff add by hand. NextChapter reviews it first (status 'pending'), like every posting that is
 * not from our own team. Public: no scope, source 'employer', confirmed for 30 days. Group only: scoped to the organization, 60 days.
 */
export function orgJobData(institutionId: string, addedBy: string, p: OrgJobInput, isPublic: boolean, now = new Date()) {
  const location = p.city && p.state ? `${p.city}, ${p.state}` : p.city || p.state || (p.remote ? 'Remote' : null)
  return {
    title: p.title,
    companyName: p.companyName,
    companyId: p.companyId,
    location,
    locationCity: p.city,
    locationState: p.state,
    locationCountry: p.state ? 'US' : null,
    workArrangement: p.remote ? 'remote' : null,
    url: p.url,
    contactEmail: p.contactEmail,
    description: p.description,
    postingType: 'direct',
    salaryMin: p.salaryMin,
    salaryMax: p.salaryMax,
    salaryCurrency: 'USD',
    payPeriod: payPeriodOf(p.salaryMin, p.salaryMax),
    paySource: p.salaryMin !== null || p.salaryMax !== null ? 'posted' : null,
    employmentType: p.employmentType,
    audienceTier: 'ALL_CANDIDATES',
    distribution: 'OPEN',
    disclosure: 'OPEN',
    status: 'pending',
    addedBy,
    postedThroughInstitutionId: institutionId,
    ...(isPublic
      ? { source: 'employer', sourceCategory: 'employer', institutionScopeId: null, expiresAt: new Date(+now + PUBLIC_JOB_DAYS * DAY_MS) }
      : { source: 'institution', institutionScopeId: institutionId, expiresAt: new Date(+now + 60 * DAY_MS) }),
  }
}

/** Where a public job stands for the person who posted it. */
export type PublicJobState = 'review' | 'live' | 'confirm_soon' | 'hidden_unconfirmed' | 'expired' | 'declined'

export function publicJobState(r: { status: string; expiresAt: Date | null; lastVerifiedAt: Date | null }, now = new Date()): PublicJobState {
  if (r.status === 'rejected') return 'declined'
  if (r.status !== 'approved') return 'review'
  if (r.expiresAt && r.expiresAt <= now) return 'expired'
  const age = r.lastVerifiedAt ? (+now - +r.lastVerifiedAt) / DAY_MS : Infinity
  if (age > PUBLIC_JOB_VERIFIED_DAYS) return 'hidden_unconfirmed'
  if (age >= CONFIRM_AFTER_DAYS) return 'confirm_soon'
  return 'live'
}

export const PUBLIC_STATE_LABEL: Record<PublicJobState, string> = {
  review: 'Waiting for NextChapter review, then the public board',
  live: 'Live on the public board',
  confirm_soon: 'Live on the public board: confirm it is still open',
  hidden_unconfirmed: 'Off the public board until you confirm it is still open',
  expired: 'Expired',
  declined: 'Not approved',
}

/** Jobs that need the "Still open" button. */
export const needsConfirm = (s: PublicJobState) => s === 'confirm_soon' || s === 'hidden_unconfirmed' || s === 'expired'
