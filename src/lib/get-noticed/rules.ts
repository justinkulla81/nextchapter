// Get noticed (owner brief, 2026-12-21): the pure rules. A job seeker opens an employer's application from one of our boards and
// applies in the employer's own system (its ATS), where applications get lost. We ask "Did you apply?" (the existing prompt on
// Home and one line in the Tuesday weekly email). On Yes, if the employer is a member company that takes flags, we offer "Let
// <company> know, and share my Dossier with them": consent for that one company. The employer sees the flag in its applicant
// tracker and in its Tuesday employer email (no new email), and a signed link to the Dossier; opening it tells the job seeker in
// their next weekly email and on Home. Seven days after the flag with no view, the weekly email carries a templated follow-up
// note (no AI) they send themselves.
//
// Design rule (owner): automated, lightweight, inexpensive, easy to maintain. No AI calls, no new email stream, no new cron, no
// staff work. Everything rides on the Tuesday emails and the hourly webhook job that already run.
//
// Pure: no database. The reads and writes are in ./server.ts.

import { normalizeOrgName } from '@/lib/text/org-name-match'
import { planAllows, type HiringPlanKey } from '@/lib/employer/hiring-plans'

const DAY = 86_400_000

/** "Let <company> know" is offered for this long after the person said they applied. */
export const OFFER_WINDOW_DAYS = 14
/** The follow-up note comes this long after the flag when the employer has not opened the Dossier. */
export const NUDGE_AFTER_DAYS = 7
/** "Your Dossier was viewed by <company>" stays on Home this long. */
export const SEEN_SHOW_DAYS = 14
/** The employer's signed Dossier link works this long after the flag (and never once the person stops sharing). */
export const DOSSIER_LINK_DAYS = 90
/** Flagged applicants listed in one employer email; the rest are in the tracker. */
export const DIGEST_MAX = 25

/**
 * "Tell me when someone from the board applies": on by default for plans with the applicant tracker (Hiring, Enterprise), off for the rest. A stored choice (the
 * employer's own toggle) wins over the default.
 */
export function flagDigestOn(plan: HiringPlanKey, stored: boolean | null | undefined): boolean {
  if (typeof stored === 'boolean') return stored
  return planAllows(plan, 'applicant_tracker')
}

/** Is this member company one we offer flags for: a hiring login (the contact who reads the tracker and the email) and opted in. */
export function takesFlags(c: { employerProfileId: string | null; plan: HiringPlanKey; flagDigest: boolean | null }): boolean {
  return !!c.employerProfileId && flagDigestOn(c.plan, c.flagDigest)
}

/** Does a board job's company name name this member company? Case, punctuation and "Inc." aside. */
export function sameCompany(jobCompany: string | null | undefined, memberName: string | null | undefined): boolean {
  if (!jobCompany || !memberName) return false
  const a = normalizeOrgName(jobCompany)
  const b = normalizeOrgName(memberName)
  return !!a && a === b
}

export interface FlagState {
  consentAt: Date | null
  declinedAt: Date | null
  withdrawnAt: Date | null
  seenAt: Date | null
  seenToldAt: Date | null
  nudgeSentAt: Date | null
}

/** A live flag: shared, not stopped. */
export const isLive = (f: Pick<FlagState, 'consentAt' | 'withdrawnAt'>) => !!f.consentAt && !f.withdrawnAt

/** Offer "Let <company> know" for an application the person said they made, within the window, when nothing was decided yet. */
export function shouldOffer(args: { answeredAt: Date | null; decided: boolean }, now = new Date()): boolean {
  if (args.decided || !args.answeredAt) return false
  return now.getTime() - args.answeredAt.getTime() <= OFFER_WINDOW_DAYS * DAY
}

/** The follow-up line is due: shared a week ago or more, not opened, not sent yet, still shared. */
export function needsNudge(f: FlagState, now = new Date()): boolean {
  if (!isLive(f) || f.seenAt || f.nudgeSentAt) return false
  return now.getTime() - f.consentAt!.getTime() >= NUDGE_AFTER_DAYS * DAY
}

/** "Your Dossier was viewed" is due in the weekly email: opened, not told yet. */
export const needsSeenLine = (f: FlagState) => isLive(f) && !!f.seenAt && !f.seenToldAt

/** Shown on Home: opened within the last two weeks. */
export const showSeenOnHome = (f: FlagState, now = new Date()) => isLive(f) && !!f.seenAt && now.getTime() - f.seenAt.getTime() <= SEEN_SHOW_DAYS * DAY

/** The Dossier link still opens. */
export function dossierLinkOpen(f: Pick<FlagState, 'consentAt' | 'withdrawnAt'>, now = new Date()): boolean {
  return isLive(f) && now.getTime() - f.consentAt!.getTime() <= DOSSIER_LINK_DAYS * DAY
}

const day = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d)

/**
 * The follow-up note, from a template (no AI). The person sends it themselves, from their own mail, to whoever they know at the
 * company (a recruiter, the hiring manager); we never send it and never know the address.
 */
export function followUpNote(a: { firstName: string | null; lastName?: string | null; jobTitle: string; companyName: string; appliedAt: Date }): { subject: string; body: string } {
  const name = [a.firstName, a.lastName].filter(Boolean).join(' ').trim()
  const subject = `Following up on my application: ${a.jobTitle}`
  const body = [
    'Hi,',
    '',
    `I applied for the ${a.jobTitle} role at ${a.companyName} on ${day(a.appliedAt)} and wanted to follow up. I'm still very interested, and I'd welcome the chance to talk about how I can help the team.`,
    '',
    'Is there anything else I can send you?',
    '',
    'Thank you,',
    name || '',
  ]
    .join('\n')
    .trimEnd()
  return { subject, body }
}

/** A mailto the person sends from their own mail: no address filled in, since we never have the recruiter's. */
export function followUpMailto(note: { subject: string; body: string }): string {
  return `mailto:?subject=${encodeURIComponent(note.subject)}&body=${encodeURIComponent(note.body)}`
}

export interface DigestFlag {
  id: string
  name: string
  jobTitle: string
  appliedAt: Date
}

/** The employer email's list: oldest application first, at most DIGEST_MAX, and how many more are in the tracker. */
export function digestList<T extends DigestFlag>(flags: T[]): { shown: T[]; more: number } {
  const sorted = [...flags].sort((a, b) => a.appliedAt.getTime() - b.appliedAt.getTime())
  return { shown: sorted.slice(0, DIGEST_MAX), more: Math.max(0, sorted.length - DIGEST_MAX) }
}

/** A person's name for the employer: first and last as they gave them; "A job seeker" when we have neither. */
export function displayName(first: string | null | undefined, last: string | null | undefined): string {
  return [first, last].map((s) => s?.trim()).filter(Boolean).join(' ') || 'A job seeker'
}

export interface WeeklyNoticedInput {
  prompt: { trackedJobId: string; title: string; companyName: string | null } | null
  seen: { id: string; companyName: string; jobTitle: string }[]
  nudge: { id: string; companyName: string; jobTitle: string; note: { subject: string; body: string } } | null
}

/** The weekly email carries at most: one "Did you apply?", up to three "viewed" lines and one follow-up. Empty: nothing to add. */
export function weeklyNoticed(input: WeeklyNoticedInput): WeeklyNoticedInput | null {
  const out = { prompt: input.prompt, seen: input.seen.slice(0, 3), nudge: input.nudge }
  return out.prompt || out.seen.length || out.nudge ? out : null
}
