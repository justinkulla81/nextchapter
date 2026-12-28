import type { InternshipField, InternshipTerm } from './fields'

// Pure helpers for the student internship board (board.ts): merging its two sources and the words each row shows.
// No database, so they are unit-tested (src/test/internship-journey.test.ts).

export interface StudentInternship {
  id: string
  title: string
  companyName: string
  location: string | null
  remote: boolean
  field: string | null
  term: string | null
  termYear: number | null
  deadline: Date | null
  url: string
  salaryMin: number | null
  salaryMax: number | null
  payPeriod: string | null
  postedAt: Date | null
  sourceName: string | null
  source: 'list' | 'board'
}

type Row = Omit<StudentInternship, 'source'>

/**
 * The two sources as one list: list rows first on ties (they carry a deadline and term), board rows filtered here by field and
 * term (they hold no such columns), one row per url and per title at an employer, soonest deadline first, then newest.
 */
export function mergeBoardRows(
  list: Row[],
  board: Row[],
  f: { field?: InternshipField; term?: InternshipTerm },
  take: number,
): StudentInternship[] {
  const seen = new Set<string>()
  const out: StudentInternship[] = []
  const add = (r: Row, source: StudentInternship['source']) => {
    const k1 = r.url
    const k2 = `${r.title.trim().toLowerCase()}|${r.companyName.trim().toLowerCase()}`
    if (seen.has(k1) || seen.has(k2)) return
    seen.add(k1)
    seen.add(k2)
    out.push({ ...r, source })
  }
  for (const r of list) add(r, 'list')
  for (const r of board) {
    if (f.field && r.field !== f.field) continue
    if (f.term && r.term !== f.term) continue
    add(r, 'board')
  }
  const t = (d: Date | null) => (d ? d.getTime() : Number.POSITIVE_INFINITY)
  out.sort((a, b) => t(a.deadline) - t(b.deadline) || (b.postedAt?.getTime() ?? 0) - (a.postedAt?.getTime() ?? 0))
  return out.slice(0, take)
}

/** "Apply by Jan 15" (with "closes in N days" inside two weeks), or the term when no deadline is stated. */
export function internshipDeadlineText(deadline: Date | null, now = new Date()): string | null {
  if (!deadline) return null
  const days = Math.ceil((deadline.getTime() - now.getTime()) / 86_400_000)
  const date = deadline.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  if (days <= 0) return 'Apply today: closes today'
  if (days <= 14) return `Apply by ${date}: closes in ${days} day${days === 1 ? '' : 's'}`
  return `Apply by ${date}`
}
