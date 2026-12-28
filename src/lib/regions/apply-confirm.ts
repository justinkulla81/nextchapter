// "Did you apply?" for Apply clicks from a region board, asked inside emails people already get (owner brief, 2026-12-24: One
// Louisville's grant counts applications through the board, and an Apply click to an employer's site is not an application until
// the person says so). Known people only: a signed-in member, or a region job alert subscriber who reached the board from their
// alert email. Anonymous clicks stay anonymous (BoardJobDay, board-job-clicks-server.ts). One row per organization, job and person
// ("BoardApplyAsk"); each job is asked about once, in the person's next weekly email (the Tuesday Market Update for a member, the
// weekly region job alert for a subscriber), at most three jobs an email, and never again once it was asked or answered.
// The answer is saved on a page's button, never on opening the email's link, so a mail scanner that follows links changes nothing.
//
// Pure: no database. Reads and writes: ./apply-confirm-server.ts.

const DAY = 86_400_000

/** Clicks older than this are not asked about. */
export const ASK_WINDOW_DAYS = 14
/** At most this many "Did you apply?" lines in one email. */
export const MAX_ASK_LINES = 3
/** Not asked while they may still be on the employer's site. */
export const ASK_AFTER_MS = 10 * 60_000
/** A signed link in an email works this long. */
export const LINK_DAYS = 30

export type AskAnswer = 'yes' | 'no'
export const isAskAnswer = (v: unknown): v is AskAnswer => v === 'yes' || v === 'no'

/** Who clicked: a member (CandidateProfile id) or an alert subscriber (HomepageLead id). The row's unique key. */
export function whoKey(p: { candidateId?: string | null; leadId?: string | null }): string | null {
  if (p.candidateId) return `c:${p.candidateId}`
  if (p.leadId) return `l:${p.leadId}`
  return null
}

export interface AskRow {
  id: string
  postingId: string
  title: string
  companyName: string | null
  lastClickedAt: Date
  askedAt: Date | null
  answer: string | null
}

/** One job is asked about once: clicked in the window (and not just now), never asked, never answered. */
export function shouldAsk(r: Pick<AskRow, 'lastClickedAt' | 'askedAt' | 'answer'>, now = new Date()): boolean {
  if (r.askedAt || r.answer) return false
  const age = now.getTime() - r.lastClickedAt.getTime()
  return age >= ASK_AFTER_MS && age <= ASK_WINDOW_DAYS * DAY
}

/** The lines for one email: newest click first, one per job, at most MAX_ASK_LINES. `skip`: jobs already answered elsewhere. */
export function pickAsks<T extends AskRow>(rows: T[], now = new Date(), skip: Set<string> = new Set()): T[] {
  const seen = new Set<string>()
  return [...rows]
    .filter((r) => shouldAsk(r, now) && !skip.has(r.postingId))
    .sort((a, b) => b.lastClickedAt.getTime() - a.lastClickedAt.getTime())
    .filter((r) => (seen.has(r.postingId) ? false : (seen.add(r.postingId), true)))
    .slice(0, MAX_ASK_LINES)
}

/** "<title> at <employer>". */
export const askJobLabel = (r: { title: string; companyName: string | null }) => `${r.title}${r.companyName ? ` at ${r.companyName}` : ''}`

/**
 * The member's weekly email lines: the board asks first, then the existing "Did you apply?" prompt (src/lib/get-noticed/) when it is
 * a different job, at most MAX_ASK_LINES in all. Keyed by the My jobs row the answer page opens.
 */
export function mergeApplyLines(
  board: { trackedJobId: string; title: string; companyName: string | null }[],
  prompt: { trackedJobId: string; title: string; companyName: string | null } | null,
): { trackedJobId: string; job: string }[] {
  const out: { trackedJobId: string; job: string }[] = []
  for (const r of [...board, ...(prompt ? [prompt] : [])]) {
    if (out.length >= MAX_ASK_LINES || out.some((o) => o.trackedJobId === r.trackedJobId)) continue
    out.push({ trackedJobId: r.trackedJobId, job: askJobLabel(r) })
  }
  return out
}

/** The answer on My jobs ("Yes, I applied", "Not yet", "Not interested") as the board ask's answer. */
export const askAnswerOf = (promptAnswer: string): AskAnswer => (promptAnswer === 'applied' ? 'yes' : 'no')

// ── "Employers viewed your profile" ─────────────────────────────────────

/**
 * Whether one portal view of the shared Dossiers counts as employers viewing those profiles: a real employer login on its own
 * account (not a NextChapter admin, not a View-as or a demo guest, not a demo organization, not someone who also holds a staff
 * seat there). Bots never reach the page: it needs a signed-in employer seat.
 */
export function countsAsEmployerView(v: { mode: string; isNcAdmin: boolean; isDemo: boolean; staffSeats: number; employerProfileId: string | null; sampleEmployer: boolean }): boolean {
  return v.mode === 'own' && !v.isNcAdmin && !v.isDemo && v.staffSeats === 0 && !!v.employerProfileId && !v.sampleEmployer
}

/** Distinct employers that viewed the person in the window, leaving out their own employer login (if they have one). */
export function distinctViewers(rows: { employerProfileId: string }[], ownEmployerProfileIds: Set<string> = new Set()): number {
  return new Set(rows.map((r) => r.employerProfileId).filter((id) => !ownEmployerProfileIds.has(id))).size
}

/** The weekly email's line, or null under one view. Never names the employers. */
export function profileViewsLine(n: number, regionName: string | null): string | null {
  if (n < 1) return null
  return `${regionName ? `Employers in ${regionName}` : 'Employers'} viewed your profile this week: ${n}`
}

// ── The employer's monthly question ─────────────────────────────────────

/** The monthly mover note's line. */
export const hireCheckQuestion = (orgName: string, monthLabel: string) => `Did you hire anyone through the ${orgName} board in ${monthLabel}?`

/** A YYYY-MM start month, not in the future and not before last year. */
export function cleanHireMonth(raw: unknown, now = new Date()): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return null
  const [y, m] = raw.split('-').map(Number)
  const t = Date.UTC(y, m - 1, 1)
  if (t > Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) return null
  if (y < now.getUTCFullYear() - 1) return null
  return raw
}

export interface HireReportRow { answer: string; memberId: string | null; postingId: string | null; answeredAt: Date; countyFips: string | null }

/**
 * The grant report's two uses of employer answers: a Yes with a person is an employer-confirmed hire (each person once, at their
 * earliest answer); a Yes with a job and no person is a job the employer marked filled (each job once). A No counts nowhere.
 */
export function splitHireReports(rows: HireReportRow[]): { hires: Map<string, { at: Date; county: string | null }>; filled: Map<string, { at: Date; county: string | null }> } {
  const hires = new Map<string, { at: Date; county: string | null }>()
  const filled = new Map<string, { at: Date; county: string | null }>()
  for (const r of rows) {
    if (r.answer !== 'yes') continue
    const target = r.memberId ? hires : r.postingId ? filled : null
    const key = r.memberId ?? r.postingId
    if (!target || !key) continue
    const had = target.get(key)
    if (!had || r.answeredAt < had.at) target.set(key, { at: r.answeredAt, county: r.countyFips })
  }
  return { hires, filled }
}
