import { logScale, type FitScore, type ScorePart } from '@/lib/geo/partner-scoring'

/**
 * The chamber lead score (0-100): how much a chamber's area needs NextChapter and how able the chamber is to buy. Seven parts,
 * each with a label, points and a note, in the same shape as the partner fit score (fitBreakdown), so FitScoreBadge shows it.
 * Area figures are ranked against every other chamber's area (a percentile), so the score says "more than most", not an
 * arbitrary threshold. A part with no data scores half its points and is marked unknown. Pure: refresh.ts feeds it.
 */

export const CHAMBER_WEIGHTS = { layoffs: 20, hiring: 15, ai: 15, relocation: 10, funding: 15, board: 5, size: 20 } as const

export interface ChamberSignals {
  /** The area the figures describe: the metro, else the county, else (a statewide chamber) the state. */
  regionLabel: string | null
  /** Workers in WARN layoff notices over the last 12 months, and per 1,000 workers (white-collar workers for a metro). */
  layoffs: { workers: number | null; per1k: number } | null
  /** White-collar openings on the board per 1,000 white-collar workers (metro figures only). */
  hiringPer1k: number | null
  /** Share of private-sector jobs in sectors AI can already do part of (QCEW). */
  aiShare: number | null
  /** Net domestic migration last year per 1,000 residents (Census Population Estimates). */
  migrationPer1k: number | null
  migrationYear: number | null
  laborForce: number | null
  /** The chamber's own revenue from its latest IRS filing; 0 for a 990-N filer (under $50,000). Null when not in the IRS file. */
  revenue: number | null
  /** An open state talent or workforce grant: the first one's title, null for none, undefined when the funding data names no states at all. */
  stateGrant: string | null | undefined
  ownBoard: { url: string } | null
}

/** Sorted figures of every chamber area, for percentiles. */
export interface ChamberDistributions { layoffs: number[]; hiring: number[]; ai: number[]; relocation: number[] }

const NEUTRAL = 0.5

/** Share of the sorted list strictly below v, plus half the ties: 0 (lowest) to 1 (highest). */
export function percentile(sorted: number[], v: number): number {
  if (sorted.length === 0) return NEUTRAL
  let lo = 0, hi = sorted.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m }
  let eq = lo
  while (eq < sorted.length && sorted[eq] === v) eq++
  return (lo + (eq - lo) / 2) / sorted.length
}

function part(key: string, label: string, max: number, frac: number | null, note: string): ScorePart {
  const known = frac !== null
  return { key, label, max, known, points: Math.round(max * (known ? Math.min(1, Math.max(0, frac!)) : NEUTRAL) * 10) / 10, note }
}

const n0 = (v: number) => Math.round(v).toLocaleString('en-US')
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-US')
const pctOf = (f: number) => `${Math.round(f * 100)}%`
const money = (v: number) => (v >= 1e6 ? `$${n1(v / 1e6)}M` : `$${n0(Math.round(v / 1000))}k`)
const rank = (f: number) => (f >= 0.5 ? `higher than ${pctOf(f)} of chamber areas` : `lower than ${pctOf(1 - f)} of chamber areas`)

export function scoreChamber(s: ChamberSignals, d: ChamberDistributions): FitScore {
  const W = CHAMBER_WEIGHTS
  const where = s.regionLabel ? ` in ${s.regionLabel}` : ''
  const parts: ScorePart[] = []

  if (s.layoffs) {
    const f = s.layoffs.workers === 0 ? 0 : percentile(d.layoffs, s.layoffs.per1k)
    parts.push(part('layoffs', 'Layoffs', W.layoffs, f,
      s.layoffs.workers === 0 ? `No WARN layoff notices${where} in the last 12 months`
        : `${s.layoffs.workers != null ? `${n0(s.layoffs.workers)} workers in WARN notices` : 'WARN layoffs'}${where} in the last 12 months, ${n1(s.layoffs.per1k)} per 1,000 workers: ${rank(f)}`))
  } else parts.push(part('layoffs', 'Layoffs', W.layoffs, null, 'No layoff figure for this area'))

  parts.push(s.hiringPer1k != null
    ? part('hiring', 'Hiring', W.hiring, percentile(d.hiring, s.hiringPer1k), `${n1(s.hiringPer1k)} open professional jobs per 1,000 white-collar workers${where}: ${rank(percentile(d.hiring, s.hiringPer1k))}`)
    : part('hiring', 'Hiring', W.hiring, null, 'Open professional jobs are counted for metro areas only; this chamber is outside one'))

  parts.push(s.aiShare != null
    ? part('ai', 'AI exposure', W.ai, percentile(d.ai, s.aiShare), `${pctOf(s.aiShare)} of private-sector jobs${where} are in sectors AI can already do part of: ${rank(percentile(d.ai, s.aiShare))}`)
    : part('ai', 'AI exposure', W.ai, null, 'No sector employment figures for this area'))

  parts.push(s.migrationPer1k != null
    ? part('relocation', 'Relocation pull', W.relocation, percentile(d.relocation, s.migrationPer1k),
      `${s.migrationPer1k >= 0 ? 'Net gain' : 'Net loss'} of ${n1(Math.abs(s.migrationPer1k))} residents per 1,000 from other US counties${s.migrationYear ? ` in ${s.migrationYear}` : ''}${where}: ${rank(percentile(d.relocation, s.migrationPer1k))}`)
    : part('relocation', 'Relocation pull', W.relocation, null, 'No migration figures for this area'))

  // Ability to pay: the chamber's own revenue (12 of 15), and an open state talent or workforce grant (3 of 15).
  const revFrac = s.revenue == null ? null : s.revenue <= 0 ? 0 : logScale(s.revenue, 50_000, 10_000_000) ?? 0
  const grantFrac = s.stateGrant === undefined ? null : s.stateGrant ? 1 : 0
  const fundFrac = revFrac == null && grantFrac == null ? null : ((revFrac ?? NEUTRAL) * 12 + (grantFrac ?? NEUTRAL) * 3) / 15
  const revNote = s.revenue == null ? 'revenue not known (not matched to an IRS filing)' : s.revenue <= 0 ? 'files the short 990-N (revenue under $50,000)' : `${money(s.revenue)} revenue in its latest IRS filing`
  const grantNote = s.stateGrant === undefined ? 'open state workforce grants not tracked yet' : s.stateGrant ? `open state grant: ${s.stateGrant}` : 'no open state talent or workforce grant on file'
  parts.push(part('funding', 'Funding', W.funding, fundFrac, `${revNote[0].toUpperCase()}${revNote.slice(1)}; ${grantNote}`))

  parts.push(part('board', 'Competitor board', W.board, s.ownBoard ? 1 : 0, s.ownBoard ? `Runs a job board (${s.ownBoard.url}): a switch prospect` : 'No competitor job board on file'))

  parts.push(s.laborForce != null && s.laborForce > 0
    ? part('size', 'Size', W.size, logScale(s.laborForce, 10_000, 3_000_000) ?? 0, `${n0(s.laborForce)} people in the labor force${where}`)
    : part('size', 'Size', W.size, null, 'No labor force figure for this area'))

  const total = Math.round(parts.reduce((t, p) => t + p.points, 0) * 10) / 10
  const coverage = Math.round((parts.filter((p) => p.known).reduce((t, p) => t + p.max, 0) / 100) * 100) / 100
  return { total, coverage, parts }
}

/** One line for a list: the two parts that earned the most against their maximum. */
export function scoreReason(s: FitScore): string {
  return [...s.parts].filter((p) => p.known && p.max > 0).sort((a, b) => b.points / b.max - a.points / a.max || b.max - a.max).slice(0, 2).map((p) => p.note).join('; ')
}
