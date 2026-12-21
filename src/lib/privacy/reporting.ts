// The one privacy rule for reports an organization shows outside its own staff (a board, a state grant officer, a member
// employer, a funder): never a count under REPORT_MIN_CELL, never a person's name, never local residents' skills.
// docs/privacy-reporting.md says where the older staff-only threshold of 5 still applies and why.
//
// Pure: no database, so the report builders and their tests share it.

import { MIN_CELL_SIZE } from '@/lib/outcomes/small-cell'
import { MIN_CELL_SIZE as STAFF_ONLY_MIN_CELL } from '@/lib/admin/cell-suppression'

/** 10: the smallest count any report shown outside the organization's own staff may print. */
export const REPORT_MIN_CELL = MIN_CELL_SIZE
/** 5: NextChapter's own admin analytics and some staff-only portal screens (see docs/privacy-reporting.md). */
export const STAFF_MIN_CELL = STAFF_ONLY_MIN_CELL

/** The count when it may be shown, else null. Zero is shown: it identifies nobody. */
export function reportCount(n: number | null | undefined, min = REPORT_MIN_CELL): number | null {
  if (n == null || !Number.isFinite(n)) return null
  if (n === 0) return 0
  return n >= min ? n : null
}

/** The words a report prints for a count. */
export function reportCountText(n: number | null | undefined, min = REPORT_MIN_CELL): string {
  const v = reportCount(n, min)
  return v === null ? `Fewer than ${min}` : v.toLocaleString('en-US')
}

/**
 * A share, only when both its parts are safe to print: the whole is at least `min`, and the part is zero or at least `min`
 * (a share of a known whole gives the part away).
 */
export function reportShare(part: number, whole: number, min = REPORT_MIN_CELL): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole < min) return null
  if (part !== 0 && part < min) return null
  return part / whole
}

/**
 * One column of counts that add up to a total the report also prints. Small cells are withheld, and when exactly one cell
 * is withheld the next smallest shown cell is withheld too, so the hidden one cannot be worked out by subtraction.
 */
export function suppressColumn(values: number[], min = REPORT_MIN_CELL): (number | null)[] {
  const out = values.map((v) => reportCount(v, min))
  const hidden = out.filter((v) => v === null).length
  if (hidden === 1) {
    let pick = -1
    out.forEach((v, i) => {
      if (v !== null && v > 0 && (pick < 0 || v < (out[pick] as number))) pick = i
    })
    if (pick >= 0) out[pick] = null
  }
  return out
}
