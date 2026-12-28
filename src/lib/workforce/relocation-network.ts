// The employer relocation network, pure parts (One Louisville, 2026-12-21). An organization recruiting people to its region needs
// employers' jobs and their willingness to consider people who are not local yet. Three signals, each saying where it came from:
//
//   - a job tag set by the employer or the organization's staff: "Open to relocators", or "Remote, then move" (start remote, move
//     within a set number of months);
//   - "Relocation assistance mentioned": found in the text of a job we read from an employer's career site (detectRelocationMention),
//     labeled as found in the posting, never as the employer's word;
//   - the employer's pledge: "We consider candidates relocating to <the area>", for all its jobs, given by the employer or recorded by
//     staff on its behalf (who recorded it is kept).
//
// Tags live in their own table (JobRelocationTag), not on ExclusiveJobPosting, so the public board's partial indexes and allowlist are
// untouched. No database here: relocation-network-server.ts reads and writes.

import { REPORT_MIN_CELL, reportCountText, suppressColumn } from '@/lib/privacy/reporting'
import type { MoveIntent } from './edo-attraction'

// ── Job tags ─────────────────────────────────────────────────────────────

export const RELOCATION_TAGS = ['open_to_relocators', 'remote_then_move', 'assistance_mentioned'] as const
export type RelocationTag = (typeof RELOCATION_TAGS)[number]
/** The two an employer or staff member sets. The third only the detector sets. */
export const SETTABLE_TAGS = ['open_to_relocators', 'remote_then_move'] as const
export type SettableTag = (typeof SETTABLE_TAGS)[number]
export type TagSource = 'employer' | 'staff' | 'detected'

export const isSettableTag = (v: unknown): v is SettableTag => typeof v === 'string' && (SETTABLE_TAGS as readonly string[]).includes(v)

/** "Remote, then move": the window to move in, in months. */
export const MOVE_WINDOW_DEFAULT = 6
export const MOVE_WINDOW_MAX = 24

/** The months typed, as a whole number from 1 to MOVE_WINDOW_MAX; the default when empty; null when it is not a number in range. */
export function moveWindow(raw: string | null | undefined): number | null {
  const s = (raw ?? '').trim()
  if (!s) return MOVE_WINDOW_DEFAULT
  const n = Number(s)
  return Number.isInteger(n) && n >= 1 && n <= MOVE_WINDOW_MAX ? n : null
}

export interface JobTagRow {
  postingId: string
  tag: RelocationTag
  source: TagSource
  moveWithinMonths: number | null
}

/** The tag's words on a job. */
export function tagLabel(t: Pick<JobTagRow, 'tag' | 'moveWithinMonths'>): string {
  if (t.tag === 'open_to_relocators') return 'Open to relocators'
  if (t.tag === 'remote_then_move') return `Remote, then move within ${t.moveWithinMonths ?? MOVE_WINDOW_DEFAULT} months`
  return 'Relocation assistance mentioned'
}

/** Why the tag is there: who said so. */
export function tagWhy(t: Pick<JobTagRow, 'tag' | 'source' | 'moveWithinMonths'>, orgName?: string | null): string {
  if (t.tag === 'assistance_mentioned') return 'Found in the posting text. The employer has not confirmed it.'
  const who = t.source === 'staff' ? (orgName ? `${orgName}, for the employer,` : 'The organization, for the employer,') : 'The employer'
  if (t.tag === 'open_to_relocators') return `${who} marked this job open to candidates moving to the area.`
  return `${who} marked this job: start remote, then move within ${t.moveWithinMonths ?? MOVE_WINDOW_DEFAULT} months.`
}

/** The tag a job shows when it has several: the employer's word first, the posting text last. */
export function primaryTag<T extends Pick<JobTagRow, 'tag'>>(tags: T[]): T | null {
  const rank = (t: RelocationTag) => (t === 'open_to_relocators' ? 0 : t === 'remote_then_move' ? 1 : 2)
  return [...tags].sort((a, b) => rank(a.tag) - rank(b.tag))[0] ?? null
}

/** The tag an employer or staff set on a job, if any (the tag control's current choice). */
export function settableTagOf(tags: Pick<JobTagRow, 'tag' | 'moveWithinMonths'>[] | undefined): { tag: SettableTag; months: number | null } | null {
  const t = (tags ?? []).find((x) => isSettableTag(x.tag))
  return t ? { tag: t.tag as SettableTag, months: t.moveWithinMonths } : null
}

/** Whether a job counts for the "Open to relocators" filter: any tag, or an employer that pledged. */
export const countsAsOpen = (tags: Pick<JobTagRow, 'tag'>[], pledged: boolean) => pledged || tags.length > 0

// ── The posting-text detector ────────────────────────────────────────────

// What a posting says when it offers help moving. Kept to phrases about the hire's own move: "relocation assistance", "relocation
// package", "relocation available", "we offer relocation".
const POSITIVE: RegExp[] = [
  /\brelocation\s+(?:assistance|package|packages|support|stipend|bonus|benefits?|reimbursement|allowance|expenses?\s+(?:paid|covered|reimbursed))\b/gi,
  /\brelocation\s+(?:is\s+|may\s+be\s+|will\s+be\s+|can\s+be\s+)?(?:available|offered|provided)\b/gi,
  /\b(?:offers?|offering|provides?|providing|covers?|covering|includes?|including|with)\s+(?:a\s+|an\s+)?(?:generous\s+|full\s+|paid\s+|competitive\s+)?relocation\b/gi,
]
// The same words negated nearby ("no relocation assistance", "relocation is not available", "not eligible for relocation").
const NEGATION = /\b(?:no|none|not|non|never|without|unable|ineligible|cannot|can't|won't|isn't|aren't|doesn't|don't|does\s+not|do\s+not|will\s+not|n\/a)\b/i
// A job whose work is relocation (a relocation consultant, a moving company) mentions the word without offering anything.
const ABOUT_RELOCATION_WORK = /\brelocation\s+(?:(?:assistance|services?|benefits?)\s+)?(?:consultant|specialist|coordinator|counselor|counsellor|manager|services?\s+(?:company|firm|provider|industry)|industry|clients?|customers?|vendors?|management\s+company)\b/i
const WINDOW = 30

/** The phrase that says so, or null. Reads the full posting text at import; the text itself is never stored for this. */
export function detectRelocationMention(text: string | null | undefined): string | null {
  if (!text) return null
  const s = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  if (!/relocation/i.test(s)) return null
  for (const re of POSITIVE) {
    re.lastIndex = 0
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const start = m.index
      const end = start + m[0].length
      // Look only inside the sentence the phrase sits in.
      const sentStart = Math.max(s.lastIndexOf('.', start), s.lastIndexOf(';', start), s.lastIndexOf('•', start), -1) + 1
      const nextStop = [s.indexOf('.', end), s.indexOf(';', end), s.indexOf('•', end)].filter((i) => i >= 0)
      const sentEnd = nextStop.length ? Math.min(...nextStop) : s.length
      const before = s.slice(Math.max(sentStart, start - WINDOW), start)
      const after = s.slice(end, Math.min(sentEnd, end + WINDOW))
      if (NEGATION.test(before) || NEGATION.test(after)) continue
      if (ABOUT_RELOCATION_WORK.test(s.slice(start, Math.min(s.length, end + 40)))) continue
      return m[0].trim()
    }
  }
  return null
}

// ── The employer pledge ──────────────────────────────────────────────────

/** The pledge, word for word. Factual; it adds no other commitment. */
export const pledgeText = (areaLabel: string) => `We consider candidates relocating to ${areaLabel}.`

/** The badge on the employer's jobs and profile. */
export const pledgeBadge = (areaLabel: string) => `Considers candidates relocating to ${areaLabel}`

/** Who gave it, for the organization's list. */
export function pledgeByLine(p: { recordedByRole: 'employer' | 'staff'; recordedBy: string; pledgedAt: Date }, orgName: string): string {
  const when = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(p.pledgedAt)
  return p.recordedByRole === 'employer' ? `Given by the employer (${p.recordedBy}), ${when}` : `Recorded by ${orgName} staff (${p.recordedBy}) for the employer, ${when}`
}

export type PledgeState = 'pledged' | 'invited' | 'none'

export function pledgeState(p: { pledgedAt: Date | null; withdrawnAt: Date | null; invitedAt: Date | null } | null): PledgeState {
  if (p?.pledgedAt && !p.withdrawnAt) return 'pledged'
  if (p?.invitedAt) return 'invited'
  return 'none'
}

/**
 * The employer's mini setup step (registered by the program builder's per-invitee setup; this is its definition and completion
 * check). Done when the pledge stands.
 */
export const pledgeStep = {
  key: 'relocation_pledge',
  title: 'Say you consider candidates moving here',
  why: (areaLabel: string) => `People planning a move to ${areaLabel} look for employers who will consider them before they arrive.`,
  how: 'One click. It shows as a small badge on your jobs and your profile. You can take it back at any time.',
  done: (f: { pledged: boolean }) => f.pledged,
  payoff: (areaLabel: string) => `Your jobs say you consider candidates relocating to ${areaLabel}, and relocators see them first.`,
} as const

// ── Drafted emails ───────────────────────────────────────────────────────

export interface Draft { subject: string; body: string }

/** "Acme's", "Sample Health Systems'". */
const possessive = (name: string) => (/s$/i.test(name.trim()) ? `${name.trim()}'` : `${name.trim()}'s`)

/** The organization's invitation to a member employer to pledge. Staff can edit it before sending. */
export function pledgeInviteDraft(a: { orgName: string; companyName: string; contactName: string | null; areaLabel: string; portalUrl: string; senderName: string | null }): Draft {
  const hi = a.contactName?.trim() ? `Hi ${a.contactName.trim().split(/\s+/)[0]},` : 'Hello,'
  return {
    subject: `Would ${a.companyName} consider candidates relocating to ${a.areaLabel}?`,
    body: [
      hi,
      '',
      `${a.orgName} is bringing people to ${a.areaLabel} to work. Many of them are deciding where to move, and they look first at employers who will consider them before they live here.`,
      '',
      `If ${a.companyName} considers candidates relocating to ${a.areaLabel}, you can say so in one click in your ${a.orgName} portal. It shows as a small badge on your jobs and your profile ("${pledgeBadge(a.areaLabel)}"). You can take it back at any time.`,
      '',
      a.portalUrl,
      '',
      'Thank you,',
      a.senderName?.trim() || a.orgName,
    ].join('\n'),
  }
}

/** The note a pledged employer sends another employer themselves, credited to the organization. */
export function pledgeReferralDraft(a: { orgName: string; fromCompany: string; areaLabel: string; joinUrl: string }): Draft {
  return {
    subject: `Hiring people moving to ${a.areaLabel}`,
    body: [
      'Hi,',
      '',
      `${a.fromCompany} works with ${a.orgName}, which brings people to ${a.areaLabel} to work. We said we consider candidates relocating here, and our jobs now show it.`,
      '',
      `If your company hires here too, ${a.orgName} can add you. Start here:`,
      a.joinUrl,
      '',
      'Best,',
    ].join('\n'),
  }
}

export const mailtoOf = (to: string, d: Draft) => `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`

// ── Ordering ─────────────────────────────────────────────────────────────

const intentRank = (i: MoveIntent | null | undefined) => (i === 'yes' ? 0 : i === 'maybe' ? 1 : 2)

/**
 * An employer's view of people, movers first: those who plan to move to the area, then those considering it, then everyone else, each
 * group in the order it came. Only reorders the rows given: the caller passes the people who chose to share their profile (the consent
 * view), so an intent known for anyone else changes nothing.
 */
export function moversFirst<T extends { memberId: string }>(rows: T[], intentByMember: Map<string, MoveIntent | null>): T[] {
  return rows
    .map((r, i) => ({ r, i, k: intentRank(intentByMember.get(r.memberId)) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.r)
}

/** Whether a person counts as committed to moving (shown "Plans to move here"). */
export const isCommittedMover = (i: MoveIntent | null | undefined) => i === 'yes'

/** A member's job list with relocator-friendly jobs first, for a member who plans or considers a move. Others' order is unchanged. */
export function relocatorsFirst<T extends { id: string }>(jobs: T[], openIds: Set<string>, mover: boolean): T[] {
  if (!mover || openIds.size === 0) return jobs
  return jobs
    .map((j, i) => ({ j, i, k: openIds.has(j.id) ? 0 : 1 }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.j)
}

// ── The monthly mover-interest report ────────────────────────────────────

/** What one mover did with one employer's jobs in the month. */
export interface MoverActivity { candidateId: string; market: string; opened: boolean; saved: boolean; applied: boolean }

export interface MoverInterestCell { value: number | null; text: string }

export interface MoverInterestRow {
  memberCompanyId: string
  name: string
  people: MoverInterestCell
  opened: MoverInterestCell
  saved: MoverInterestCell
  applied: MoverInterestCell
  /** Markets the movers came from, each with at least REPORT_MIN_CELL people; smaller markets are folded into "Other markets". */
  markets: { name: string; cell: MoverInterestCell }[]
  /** Whether any mover looked at all (no count; it decides whether the monthly section is sent). */
  active: boolean
}

const cell = (n: number): MoverInterestCell => {
  const text = reportCountText(n)
  return { value: text.startsWith('Fewer') ? null : n, text }
}

/**
 * One employer's month: how many movers (people from outside the region who plan or consider a move) opened, saved or applied to its
 * jobs, and from which markets. Counts of people only, never a name; every count under REPORT_MIN_CELL is withheld, and markets under
 * it are folded together (a market's count is withheld again when the fold leaves exactly one small one visible by subtraction).
 */
export function buildMoverInterestRow(company: { id: string; name: string }, activity: MoverActivity[], marketName: (key: string) => string): MoverInterestRow {
  const people = new Map<string, MoverActivity>()
  for (const a of activity) {
    const p = people.get(a.candidateId)
    people.set(a.candidateId, p ? { ...p, opened: p.opened || a.opened, saved: p.saved || a.saved, applied: p.applied || a.applied } : { ...a })
  }
  const list = [...people.values()]
  const byMarket = new Map<string, number>()
  for (const p of list) byMarket.set(p.market, (byMarket.get(p.market) ?? 0) + 1)
  const big = [...byMarket.entries()].filter(([, n]) => n >= REPORT_MIN_CELL).sort((a, b) => b[1] - a[1])
  const restN = list.length - big.reduce((n, [, v]) => n + v, 0)
  const values = [...big.map(([, n]) => n), ...(restN > 0 ? [restN] : [])]
  const shown = suppressColumn(values)
  const markets = [...big.map(([k]) => marketName(k)), ...(restN > 0 ? ['Other markets'] : [])].map((name, i) => ({
    name,
    cell: { value: shown[i], text: shown[i] === null ? `Fewer than ${REPORT_MIN_CELL}` : (shown[i] as number).toLocaleString('en-US') },
  }))
  return {
    memberCompanyId: company.id,
    name: company.name,
    people: cell(list.length),
    opened: cell(list.filter((p) => p.opened).length),
    saved: cell(list.filter((p) => p.saved).length),
    applied: cell(list.filter((p) => p.applied).length),
    // Nothing by market until the total itself can be shown.
    markets: list.length >= REPORT_MIN_CELL ? markets : [],
    active: list.length > 0,
  }
}

/**
 * Whether a weekly employer digest is the month's first, the one that carries last month's mover-interest section. The digest goes
 * out on Tuesdays, so the first one falls on day 1 to 7 (UTC).
 */
export const isFirstDigestOfMonth = (now = new Date()) => now.getUTCDate() <= 7

/** The month the monthly report covers when sent today: the last full calendar month (UTC). */
export function moverReportMonth(now = new Date()): { key: string; label: string; from: Date; to: Date } {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 1, 1))
  const key = `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}`
  return { key, label: new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(from), from, to }
}

/**
 * The monthly email to an employer that gets no weekly digest. Sent automatically on the first Tuesday of the month (owner, 2026-12-21:
 * no staff review step). Counts only.
 */
export function moverReportDraft(a: {
  orgName: string
  areaLabel: string
  monthLabel: string
  row: MoverInterestRow
  contactName: string | null
  /** A Free member employer (src/lib/employer/hiring-plans.ts): the count of people who share with hiring companies, and where to see who. */
  talent?: { line: string; planLabel: string; portalUrl: string } | null
  /** "Did you hire anyone through the <org> board in <month>?" with its two links (src/lib/regions/apply-confirm.ts). */
  hireCheck?: { question: string; yesUrl: string; noUrl: string } | null
}): Draft {
  const r = a.row
  const hi = a.contactName?.trim() ? `Hi ${a.contactName.trim().split(/\s+/)[0]},` : 'Hello,'
  const lines = [
    hi,
    '',
    `Here is how relocators (people planning a move to ${a.areaLabel}) engaged with ${possessive(r.name)} jobs in ${a.monthLabel}, from ${a.orgName}.`,
    '',
    `Relocators who looked at your jobs: ${r.people.text}`,
    `Opened a job: ${r.opened.text}`,
    `Saved a job: ${r.saved.text}`,
    `Applied: ${r.applied.text}`,
  ]
  if (r.markets.length) {
    lines.push('', 'Where they are moving from:')
    for (const m of r.markets) lines.push(`- ${m.name}: ${m.cell.text}`)
  }
  if (a.talent) lines.push('', a.talent.line, `On ${a.talent.planLabel} you see the people who share their ${a.talent.line.includes('Dossier') ? 'Dossier' : 'Dossier (their candidate profile)'} with hiring companies and can ask each for an introduction, in your portal: ${a.talent.portalUrl}`)
  if (a.hireCheck) lines.push('', a.hireCheck.question, `Yes, tell us who: ${a.hireCheck.yesUrl}`, `No: ${a.hireCheck.noUrl}`)
  lines.push('', `Counts of people only, never names. A count under ${REPORT_MIN_CELL} is shown as "Fewer than ${REPORT_MIN_CELL}".`, 'Reply to this email to stop these monthly reports.', '', a.orgName)
  return { subject: `Relocators to ${a.areaLabel} who looked at ${possessive(r.name)} jobs, ${a.monthLabel}`, body: lines.join('\n') }
}

// ── The organization's feed ──────────────────────────────────────────────

export type RelocationFeedEvent =
  | { kind: 'pledge'; institutionId: string; memberCompanyId: string; companyName: string; by: 'employer' | 'staff' }
  | { kind: 'job_tagged'; institutionId: string; postingId: string; title: string; companyName: string; tag: SettableTag; by: 'employer' | 'staff' }

/** The line the organization's feed shows. */
export function relocationFeedItem(e: RelocationFeedEvent): { title: string; body: string } {
  if (e.kind === 'pledge') {
    return { title: `${e.companyName} now considers relocators`, body: e.by === 'employer' ? 'The employer added the pledge from its portal.' : 'Your staff recorded it for the employer.' }
  }
  return { title: `${e.companyName}: ${e.title} is open to relocators`, body: e.tag === 'remote_then_move' ? 'Marked remote, then move.' : 'Marked open to relocators.' }
}
