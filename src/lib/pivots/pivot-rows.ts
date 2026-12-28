// The rows behind the nightly pivot-market pass (rebuild-market-stats.ts), and how one night's rows are carried to the next. Pure.
//
// The pass used to read every live job and every job archived in the last 180 days from BoardLightRow each night: ~1.9M rows, ~0.35 GB a
// day (2026-12-19), plus the start of the description of every generic title (~35k rows, ~0.07 GB). It now stores its rows compactly
// (board-snapshots storage, kind 'pivot-rows') and the next night replaces only the jobs whose facts changed since (facts-changes.ts,
// ExclusiveJobPosting."factsChangedAt"), drops the rows time moved out, and reads descriptions only for new or retitled generic titles.

import { carryForward } from '@/lib/jobs/facts-changes'
import type { MarketInputRow } from './market-stats'

/** Archived jobs opened longer ago than this can't fall in any trend window (market-stats.ts aggregateMarketRows). */
export const HISTORY_DAYS = 180
const DAY = 86_400_000

/**
 * One job as the pass stores it. Archived rows carry only what their age needs (aggregateMarketRows reads nothing else of them).
 * Dates are epoch ms, not Date objects: ~2M rows are held at once and a Date costs ~100 bytes on the heap, so numbers and shared strings
 * take a row from ~580 to ~230 bytes. Held as Dates the rows filled the 2.1 GB heap of the function (2026-12-22, PR notes).
 */
export interface PivotRow extends Omit<MarketInputRow, 'postedAt' | 'createdAt' | 'archivedAt'> {
  postedAt: number | null
  createdAt: number
  archivedAt: number | null
  employmentType: string | null
  /** Live rows only: when the posting expires (the live filter is expiresAt in the future). */
  expiresAt: number | null
  /** For a generic title: the role read from the start of its description (null: none found). Undefined: not read yet. */
  descHint?: string | null
}

/** Whether a row still belongs at `now`: live and not expired, or archived in the window and opened within it. */
export function pivotRowBelongs(r: Pick<PivotRow, 'archivedAt' | 'expiresAt' | 'postedAt' | 'createdAt'>, now: Date): boolean {
  const t = now.getTime()
  if (r.archivedAt === null) return r.expiresAt === null || r.expiresAt > t
  const since = t - HISTORY_DAYS * DAY
  return r.archivedAt >= since && (r.postedAt ?? r.createdAt) >= since
}

/** Live rows of `base` whose stored expiry has passed by `now`: their current expiry is read again (the feed pushes it out without stamping a change). */
export function expiryToRecheck(base: readonly PivotRow[], now: Date): string[] {
  const t = now.getTime()
  return base.filter((r) => r.archivedAt === null && r.expiresAt !== null && r.expiresAt <= t).map((r) => r.id)
}

/**
 * Last night's rows carried to `now`: the base with its rechecked expiries applied (`expiry`: id → current expiresAt, absent = unreadable,
 * the row is dropped), less every changed id and every row that no longer belongs, plus the changed rows as they are now. A changed row
 * keeps the base's description hint while its title is unchanged (a description edit alone stamps no change).
 */
export function carryPivotRows(
  base: readonly PivotRow[],
  changed: ReadonlySet<string>,
  fresh: readonly PivotRow[],
  expiry: ReadonlyMap<string, number | null>,
  now: Date
): PivotRow[] {
  const t = now.getTime()
  const hints = new Map<string, { title: string; hint: string | null }>()
  const rebased: PivotRow[] = []
  for (const r of base) {
    if (r.descHint !== undefined && changed.has(r.id)) hints.set(r.id, { title: r.title, hint: r.descHint })
    if (r.archivedAt === null && r.expiresAt !== null && r.expiresAt <= t && !changed.has(r.id)) {
      if (!expiry.has(r.id)) continue
      rebased.push({ ...r, expiresAt: expiry.get(r.id) ?? null })
    } else rebased.push(r)
  }
  const withHints = fresh.map((r) => {
    const h = hints.get(r.id)
    return h && h.title === r.title && r.descHint === undefined ? { ...r, descHint: h.hint } : r
  })
  return carryForward(rebased, changed, withHints, (r) => pivotRowBelongs(r, now))
}

// Stored column by column, every string once per part in a table (-1 = null), dates as epoch ms. descHint: -2 = not read.
const STRING_COLUMNS = ['title', 'companyName', 'location', 'level', 'sourceCategory', 'employmentType'] as const
const NUMBER_COLUMNS = ['sourceCount', 'salaryMin', 'salaryMax'] as const
const DATE_COLUMNS = ['postedAt', 'createdAt', 'archivedAt', 'expiresAt'] as const

interface EncodedPivotRows {
  v: 1
  strings: string[]
  ids: string[]
  cols: Record<string, (number | null)[]>
}

export function encodePivotRows(rows: readonly PivotRow[]): EncodedPivotRows {
  const strings: string[] = []
  const index = new Map<string, number>()
  const ref = (v: string | null | undefined): number => {
    if (v === undefined) return -2
    if (v === null) return -1
    let i = index.get(v)
    if (i === undefined) {
      i = strings.length
      strings.push(v)
      index.set(v, i)
    }
    return i
  }
  const cols: Record<string, (number | null)[]> = {}
  for (const c of STRING_COLUMNS) cols[c] = rows.map((r) => ref(r[c]))
  for (const c of NUMBER_COLUMNS) cols[c] = rows.map((r) => r[c])
  for (const c of DATE_COLUMNS) cols[c] = rows.map((r) => r[c])
  cols.descHint = rows.map((r) => ref(r.descHint))
  return { v: 1, strings, ids: rows.map((r) => r.id), cols }
}

/** A part's rows; null when it was not written in this format. `pool` makes one string of a value repeated across parts. */
export function decodePivotRows(encoded: unknown, pool: Map<string, string> = new Map()): PivotRow[] | null {
  const e = encoded as EncodedPivotRows | null
  if (!e || e.v !== 1 || !Array.isArray(e.ids) || !Array.isArray(e.strings) || !e.cols) return null
  const all = [...STRING_COLUMNS, ...NUMBER_COLUMNS, ...DATE_COLUMNS, 'descHint']
  if (!all.every((c) => Array.isArray(e.cols[c]) && e.cols[c].length === e.ids.length)) return null
  const s = e.strings.map((v) => {
    const hit = pool.get(v)
    if (hit !== undefined) return hit
    pool.set(v, v)
    return v
  })
  const str = (c: string, i: number): string | null | undefined => {
    const k = e.cols[c][i] as number
    return k === -2 ? undefined : k < 0 ? null : s[k]
  }
  const date = (c: string, i: number): number | null => e.cols[c][i]
  const out: PivotRow[] = new Array(e.ids.length)
  for (let i = 0; i < e.ids.length; i++) {
    const row: PivotRow = {
      id: e.ids[i],
      title: str('title', i) ?? '',
      companyName: str('companyName', i) ?? null,
      location: str('location', i) ?? null,
      level: str('level', i) ?? null,
      sourceCategory: str('sourceCategory', i) ?? null,
      employmentType: str('employmentType', i) ?? null,
      sourceCount: e.cols.sourceCount[i],
      salaryMin: e.cols.salaryMin[i],
      salaryMax: e.cols.salaryMax[i],
      postedAt: date('postedAt', i),
      createdAt: date('createdAt', i)!,
      archivedAt: date('archivedAt', i),
      expiresAt: date('expiresAt', i),
    }
    const hint = str('descHint', i)
    if (hint !== undefined) row.descHint = hint
    out[i] = row
  }
  return out
}
