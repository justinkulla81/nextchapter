// Applying from out of town: what to put for an address, honest answers to an applicant system's location questions,
// and a note for the recruiter, for a job in a city the member does not live in. Pure and client-safe; the drafts are
// unit-tested (src/test/relocation-planner.test.ts). We only draft: the member copies and sends. We never write an
// address the member does not live at, and nothing is sent for them.

import { moveMonthLabel } from './planner'

export interface LocalHelp {
  name: string
  href: string
  /** What it does for someone moving in, in one line. */
  what: string
  external: boolean
}

export interface FromAwayHelp {
  /** The job's (or place's) town and state. */
  city: string
  st: string
  /** Where the member lives ("Boston, MA"), or null when we cannot place them. */
  homeName: string | null
  /** The month they plan to move by ("2027-03"), or null when not set. */
  moveBy: string | null
  /** A relocation program, then the area's workforce board. */
  help: LocalHelp[]
  /** One of the member's own contacts at the employer, recruiters first; null when they have none. */
  contact: { name: string; email: string | null; title: string | null } | null
  /** On a job page: the job. Null on a planner row. */
  job: { id: string; title: string; company: string | null } | null
}

export interface FromAwayDrafts {
  address: string
  within50: string
  relocate: string
  note: string
}

/** The four drafts for one city and move month. Without a month they say "soon" rather than invent a date. */
export function fromAwayDrafts(city: string, st: string, moveBy: string | null, job: { title: string } | null): FromAwayDrafts {
  const when = moveMonthLabel(moveBy)
  return {
    address: when ? `${city}, ${st} (relocating ${when})` : `${city}, ${st} (relocating)`,
    within50: when
      ? `Not yet. I am relocating to ${city} by ${when} and can work on site from then.`
      : `Not yet. I am relocating to ${city} and can work on site once I arrive.`,
    relocate: when ? `Yes. I am moving to ${city}, ${st} in ${when}, at my own expense.` : `Yes. I am moving to ${city}, ${st}, at my own expense.`,
    note: `I just applied for ${job ? `the ${job.title} role` : 'your [role] opening'}. I am moving to ${city}${when ? ` in ${when}` : ''}, so my current address may read as out of the area. I can interview in person on a week's notice and start once I arrive.`,
  }
}

/** A compose link the member sends themselves (mailto), with the note filled in. */
export function noteMailto(email: string, job: { title: string } | null, note: string): string {
  const subject = job ? `My application for ${job.title}` : 'My application'
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(note)}`
}

/** The next twelve months from `now`, as "YYYY-MM" values with their labels, for the move-date choice. */
export function moveMonthOptions(now = new Date()): { value: string; label: string }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i + 1, 1))
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    return { value, label: moveMonthLabel(value)! }
  })
}
