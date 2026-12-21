// Three loops for an economic development organization's members (owner, 2026-12-21). Pure and client-safe; the database
// side is talent-exchange.ts, mover-coaching.ts and household.ts.
//
// 1. Talent exchange: people a member company laid off, who chose to (off by default), are shown first and without their
//    names to the other member companies hiring in their field. A company says "Interested"; the person is asked; only on
//    yes does each see the other's contact details.
// 2. Coaching for movers: the organization gives a sign-up who plans to move 1 or 3 coaching sessions, and sees how many
//    were used.
// 3. Households: a sign-up moving with a partner who also needs a job sends the partner a link themselves. The partner's
//    sign-up joins their household, and the organization counts households, which is what relocation grants count.

import { EMPLOYER_MIN_CELL_SIZE } from '@/lib/employer/candidate-identity-guard'

// ── Talent exchange ─────────────────────────────────────────────────────────

/** "Candidate A" … "Candidate Z", then "Candidate AA", "Candidate AB" … Position in the list, never anything about the person. */
export function anonymousLabel(index: number): string {
  let n = Math.max(0, Math.floor(index))
  let s = ''
  do {
    s = String.fromCharCode(65 + (n % 26)) + s
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return `Candidate ${s}`
}

export type ExchangePerson = {
  memberId: string
  /** The member company that laid them off: never shown, only used to keep them off that company's own list. */
  fromCompanyId: string | null
  roleFamily: string | null
  years: number | null
  skills: string[]
  joinedAt: Date | null
}

/** Skills shown on an anonymous card: their confirmed skills, else the résumé's, deduplicated, at most five. */
export function cardSkills(confirmed: readonly string[], resume: readonly string[], max = 5): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const s of confirmed.length ? confirmed : resume) {
    const k = s.trim()
    if (!k || seen.has(k.toLowerCase())) continue
    seen.add(k.toLowerCase())
    out.push(k)
    if (out.length >= max) break
  }
  return out
}

/** Years shown as a band, so an exact number never narrows a small pool down to one person. */
export function yearsBand(years: number | null): string | null {
  if (years == null || years < 0) return null
  if (years < 3) return 'Under 3 years'
  if (years < 6) return '3 to 5 years'
  if (years < 11) return '6 to 10 years'
  if (years < 16) return '11 to 15 years'
  return 'Over 15 years'
}

/**
 * The list a hiring member company sees: never the people it laid off itself; people in the fields it hires for first,
 * then everyone else; newest sign-ups first inside each group. Labels are given after sorting.
 */
export function exchangeListFor<T extends ExchangePerson>(people: readonly T[], viewer: { companyId: string | null; fields: readonly string[] }) {
  const fields = new Set(viewer.fields)
  const rows = people
    .filter((p) => !viewer.companyId || p.fromCompanyId !== viewer.companyId)
    .map((p) => ({ ...p, fieldMatch: !!p.roleFamily && fields.has(p.roleFamily) }))
  rows.sort((a, b) => Number(b.fieldMatch) - Number(a.fieldMatch) || (b.joinedAt?.getTime() ?? 0) - (a.joinedAt?.getTime() ?? 0))
  return rows.map((p, i) => ({ ...p, label: anonymousLabel(i) }))
}

/** The functions a company hires for, from the titles of the roles it posted. */
export function hiringFields(titles: readonly string[], inferFunction: (t: string) => string | null): string[] {
  const out = new Set<string>()
  for (const t of titles) {
    const f = inferFunction(t)
    if (f && f !== 'General' && f !== 'Other') out.add(f)
  }
  return [...out]
}

/** An organization's view of the exchange: a count shows only once it reaches the employer minimum cell (10). */
export function exchangeCell(n: number): { shown: boolean; text: string } {
  return n >= EMPLOYER_MIN_CELL_SIZE ? { shown: true, text: n.toLocaleString('en-US') } : { shown: false, text: `Fewer than ${EMPLOYER_MIN_CELL_SIZE}` }
}

// ── Coaching for movers ─────────────────────────────────────────────────────

/** The packages an organization gives. Two discrete choices, so they render as two buttons. */
export const COACHING_PACKAGES = [1, 3] as const
export type CoachingPackage = (typeof COACHING_PACKAGES)[number]

export function isCoachingPackage(n: unknown): n is CoachingPackage {
  return COACHING_PACKAGES.includes(n as CoachingPackage)
}

/** A sign-up who plans to move: they told NextChapter they are moving or will move, and shared that with the organization. */
export function plansToMove(p: { sharedNeeds: boolean; journey: string | null; moveDriver: string | null; relocationScope: string | null; openToRelocation: boolean }): boolean {
  if (!p.sharedNeeds) return false
  return p.journey === 'EXPLORING_MOVE' || p.moveDriver === 'relocating' || p.relocationScope === 'STATES' || p.relocationScope === 'ANYWHERE' || p.openToRelocation
}

export type CoachingTotals = { people: number; given: number; used: number }

/** What the organization sees: people given coaching, sessions given, sessions used. Never which sessions, or with whom. */
export function coachingTotals(grants: readonly { candidateId: string; sessionsTotal: number | null; sessionsUsed: number }[]): CoachingTotals {
  const people = new Set(grants.map((g) => g.candidateId)).size
  const given = grants.reduce((n, g) => n + (g.sessionsTotal ?? 0), 0)
  const used = grants.reduce((n, g) => n + Math.min(g.sessionsUsed, g.sessionsTotal ?? g.sessionsUsed), 0)
  return { people, given, used }
}

// ── Households ──────────────────────────────────────────────────────────────

/** People counted as households: every participant is one, except a partner who joined someone else's. */
export function householdCount(participants: number, joinedPartners: number): number {
  return Math.max(0, participants - Math.max(0, joinedPartners))
}

export function householdInviteUrl(origin: string, slug: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/i/${slug}/join/household?t=${encodeURIComponent(token)}`
}

/** A mailto the person sends from their own email. NextChapter never sends it for them. */
export function householdMailto(args: { orgName: string; fromFirstName: string | null; url: string }): string {
  const subject = `Join me on ${args.orgName}`
  const body = [
    `I signed up with ${args.orgName} for help finding work here, and you can too. It's free.`,
    '',
    `Sign up with this link so we're counted as one household: ${args.url}`,
    ...(args.fromFirstName ? ['', args.fromFirstName] : []),
  ].join('\n')
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/
export function isHouseholdToken(t: string): boolean {
  return TOKEN.test(t)
}
