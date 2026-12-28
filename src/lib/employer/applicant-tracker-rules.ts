// The light applicant tracker (Hiring and up), pure parts: stages, notes, what the employer sees of an applicant, and the
// mailto link the employer sends from their own mail. No database here (./applicant-tracker-server.ts).
//
// Privacy: an applicant sees nothing new. The stage and notes are the employer's own and are never shown to the applicant.
// The employer sees only what the applicant sent with the application (NativeJobApplication.shared, the snapshot the person
// reviewed field by field), or what the employer typed in for someone who applied elsewhere. Nothing else about the person
// is read. NextChapter never sends the email: the link opens the employer's own mail program.

export const APPLICANT_STAGES = [
  { key: 'NEW', label: 'New' },
  { key: 'REVIEWING', label: 'Reviewing' },
  { key: 'INTERVIEW', label: 'Interview' },
  { key: 'OFFER', label: 'Offer' },
  { key: 'HIRED', label: 'Hired' },
  { key: 'NOT_A_FIT', label: 'Not a fit' },
] as const
export type ApplicantStage = (typeof APPLICANT_STAGES)[number]['key']

export const isApplicantStage = (v: unknown): v is ApplicantStage => APPLICANT_STAGES.some((s) => s.key === v)
export const stageLabel = (s: string) => APPLICANT_STAGES.find((x) => x.key === s)?.label ?? s

export const NOTE_MAX = 2000
export const cleanNote = (raw: unknown) => String(raw ?? '').replace(/\r\n/g, '\n').trim().slice(0, NOTE_MAX) || null

/**
 * One row in the tracker. `source` APPLIED: applied on NextChapter; ADDED: the employer added someone who applied elsewhere;
 * FLAGGED: someone from the board who applied in the employer's own system and let it know, sharing their Dossier with it
 * (src/lib/get-noticed/).
 */
export interface TrackedApplicant {
  id: string
  postingId: string
  source: 'APPLIED' | 'ADDED' | 'FLAGGED'
  /** FLAGGED only: the signed Dossier link, and whether the employer has opened it. */
  dossierUrl?: string | null
  seen?: boolean
  name: string
  email: string | null
  phone: string | null
  linkedInUrl: string | null
  location: string | null
  stage: ApplicantStage
  note: string | null
  appliedAt: Date
  hiredAt: Date | null
}

/** The fields an employer may see from an application snapshot: exactly what the person chose to send, nothing more. */
export function fromSnapshot(shared: unknown): Pick<TrackedApplicant, 'name' | 'email' | 'phone' | 'linkedInUrl' | 'location'> {
  const s = (shared && typeof shared === 'object' ? shared : {}) as Record<string, unknown>
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null)
  return { name: text(s.name) ?? 'Applicant', email: text(s.email), phone: text(s.phone), linkedInUrl: text(s.linkedInUrl), location: text(s.location) }
}

/** The employer's own email to an applicant, sent from their own mail program. */
export function applicantMailto(a: { name: string; email: string | null }, job: { title: string }, company: string): string | null {
  if (!a.email) return null
  const first = a.name.split(/\s+/)[0] || 'there'
  const subject = `Your application for ${job.title} at ${company}`
  const body = `Hi ${first},\n\nThank you for applying for ${job.title} at ${company}.\n\n`
  return `mailto:${encodeURIComponent(a.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Counts by stage, every stage present (zero when empty), in stage order. */
export function stageCounts(rows: { stage: ApplicantStage }[]): { key: ApplicantStage; label: string; count: number }[] {
  return APPLICANT_STAGES.map((s) => ({ key: s.key, label: s.label, count: rows.filter((r) => r.stage === s.key).length }))
}

/** When a stage change marks the hire: moving to Hired sets the date (kept if already hired); moving away clears it. */
export function hiredAtFor(stage: ApplicantStage, previous: Date | null, now = new Date()): Date | null {
  if (stage !== 'HIRED') return null
  return previous ?? now
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** An applicant the employer adds by hand (applied on their own site, at a job fair). Name required, email optional. */
export function parseAddedApplicant(f: { name: unknown; email: unknown }): { name: string; email: string | null } | { error: string } {
  const name = String(f.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!name) return { error: 'Add the person’s name.' }
  const email = String(f.email ?? '').trim().toLowerCase().slice(0, 200)
  if (email && !EMAIL.test(email)) return { error: 'That email doesn’t look right. Fix it or leave it empty.' }
  return { name, email: email || null }
}

/** The export's columns: one row per applicant, the employer's own tracker. */
export const APPLICANT_EXPORT_COLUMNS = ['job', 'name', 'email', 'phone', 'location', 'stage', 'applied', 'hired', 'source', 'note'] as const
