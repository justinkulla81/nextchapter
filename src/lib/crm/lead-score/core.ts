/**
 * The one CRM lead score (owner, 2026-12-22: "there is one deal score but different deal types. Is it an employer (outplacement or
 * hiring, etc), workforce, grants, rfp, investment, could be multiple").
 *
 * Every deal type is scored 0-100 on the same scale by one scorer (scorers.ts), each built from parts with a label, points, a maximum
 * and a note that says why. An organization gets a score for every type that applies to it; its lead score is the best of them and
 * its lead type is that deal type (rollUp). All types are kept and shown. Priority (how urgent the next step is) is a separate
 * number and never mixed in. The owner's hand grade (leadQuality, "Grade (your call)") is his and is read only when he set it.
 *
 * Pure: no reads. The nightly loader is load.ts (called by recompute-scores.ts).
 */

export const DEAL_TYPES = ['EMPLOYER_OUTPLACEMENT', 'EMPLOYER_HIRING', 'WORKFORCE', 'COLLEGE', 'GRANT', 'RFP', 'INVESTMENT'] as const
export type DealType = (typeof DEAL_TYPES)[number]

export const DEAL_TYPE_LABELS: Record<DealType, string> = {
  EMPLOYER_OUTPLACEMENT: 'Employer: outplacement',
  EMPLOYER_HIRING: 'Employer: hiring',
  WORKFORCE: 'Workforce partner',
  COLLEGE: 'College',
  GRANT: 'Grant funder',
  RFP: 'RFP or bid',
  INVESTMENT: 'Investor',
}

export const isDealType = (v: unknown): v is DealType => typeof v === 'string' && (DEAL_TYPES as readonly string[]).includes(v)

export interface LeadPart { label: string; points: number; max: number; note: string }

export type LeadBand = 'hot' | 'warm' | 'cool' | 'cold'
export const BAND_LABELS: Record<LeadBand, string> = { hot: 'Hot', warm: 'Warm', cool: 'Cool', cold: 'Cold' }

/** How a grant or RFP stands on time: still open, or closed up to a year ago (an after-award target). */
export type DeadlineStage = 'open' | 'after_award'

export interface DealScore {
  type: DealType
  score: number
  band: LeadBand
  parts: LeadPart[]
  /** The strongest reasons, in words. */
  why: string
  /** Which scorer or record it came from ("chamber lead score", "workforce board fit score", "template"). */
  source: string
  /** Grants and RFPs only: open, or after the award (sell to the winner as a sub-vendor, or line up the next round). */
  stage?: DeadlineStage
  /** Grants and RFPs only: the bid or program the score rests on. */
  subject?: string
}

export interface LeadRollUp { leadScore: number | null; leadDealType: DealType | null; leadScores: DealScore[] }

export const round1 = (n: number) => Math.round(n * 10) / 10
export const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)

/** Hot 60+, warm 40+, cool 20+, else cold. Something marked lost or graded D by the owner always reads cold. */
export function bandFor(score: number, dead = false): LeadBand {
  if (dead) return 'cold'
  return score >= 60 ? 'hot' : score >= 40 ? 'warm' : score >= 20 ? 'cool' : 'cold'
}

/** A part: `frac` of `max` points (null = not known, 40% of the points so an unresearched lead can't win on ignorance). */
export function part(label: string, max: number, frac: number | null, note: string): LeadPart {
  return { label, max, points: round1(max * (frac === null ? 0.4 : clamp01(frac))), note }
}

/** Score = the parts' points over their maximum, on 0-100. */
export function finish(type: DealType, parts: LeadPart[], source: string, opts: { dead?: boolean; why?: string; stage?: DeadlineStage; subject?: string } = {}): DealScore {
  const max = parts.reduce((s, p) => s + p.max, 0)
  const got = parts.reduce((s, p) => s + p.points, 0)
  const score = max > 0 ? round1(Math.min(100, (got / max) * 100)) : 0
  const why = opts.why ?? [...parts].filter((p) => p.points > 0 && p.note).sort((a, b) => b.points / (b.max || 1) - a.points / (a.max || 1)).slice(0, 3).map((p) => p.note).join(' · ')
  return {
    type, score, band: bandFor(score, opts.dead), parts, why: why.slice(0, 500), source,
    ...(opts.stage ? { stage: opts.stage } : {}), ...(opts.subject ? { subject: opts.subject.slice(0, 200) } : {}),
  }
}

/** The org's lead score is its best deal type; every type is kept, best first. Ties go to the earlier type in DEAL_TYPES. */
export function rollUp(scores: DealScore[]): LeadRollUp {
  const best = new Map<DealType, DealScore>()
  for (const s of scores) if (!best.has(s.type) || s.score > best.get(s.type)!.score) best.set(s.type, s)
  const sorted = [...best.values()].sort((a, b) => b.score - a.score || DEAL_TYPES.indexOf(a.type) - DEAL_TYPES.indexOf(b.type))
  return { leadScore: sorted[0]?.score ?? null, leadDealType: sorted[0]?.type ?? null, leadScores: sorted }
}

/** Reads the stored leadScores JSON back, dropping anything malformed. */
export function readLeadScores(v: unknown): DealScore[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is DealScore => !!x && typeof x === 'object' && isDealType((x as DealScore).type) && typeof (x as DealScore).score === 'number')
    .map((x) => ({ ...x, parts: Array.isArray(x.parts) ? x.parts : [], why: x.why ?? '', source: x.source ?? '' }))
}

/** The deal type an opportunity's pipeline sets, or null for pipelines that are not a deal with the org (job seekers, recruiting). */
export function dealTypeForPipeline(pipelineKey: string, title = '', funderKind: string | null = null): DealType | null {
  switch (pipelineKey) {
    case 'outplacement': return 'EMPLOYER_OUTPLACEMENT'
    case 'hiring_managers': case 'employee_recruiting': return 'EMPLOYER_HIRING'
    case 'workforce_opportunities': return isRfpText(title) ? 'RFP' : 'WORKFORCE'
    case 'grants': return isRfpText(title) ? 'RFP' : 'GRANT'
    case 'fundraising': return funderKind === 'GRANT' || funderKind === 'CORPORATE_PROGRAM' ? 'GRANT' : 'INVESTMENT'
    default: return null
  }
}

const RFP_TEXT = /\b(rfp|rfq|rfi|rfa|bids?|solicitation|procurement|re-?bid|contracts?|request for (proposals?|qualifications|information|applications)|tender|pre-?solicitation|sources sought)\b/i
export const isRfpText = (t: string | null | undefined) => !!t && RFP_TEXT.test(t)

// What NextChapter does, for "is this related to us": workforce, careers, layoffs, retraining, AI and work.
const OUR_WORK = /\b(workforce|careers?|job ?seekers?|jobs?|employment|unemploy\w*|re-?employ\w*|dislocated|displaced|laid[- ]off|layoffs?|reskill\w*|upskill\w*|retrain\w*|training|outplacement|coach\w*|talent|future of work|economic mobility|artificial intelligence|ai|labor|rapid response|transition\w*|wioa|apprentice\w*|economic development)\b/gi

/** How related a text is to what we do: 1 (two or more of our themes), 0.6 (one), 0.15 (text but none), null (no text). */
export function relatedness(text: string | null | undefined): { frac: number | null; hits: string[] } {
  const t = (text ?? '').trim()
  if (!t) return { frac: null, hits: [] }
  const hits = [...new Set((t.match(OUR_WORK) ?? []).map((h) => h.toLowerCase()))]
  return { frac: hits.length >= 2 ? 1 : hits.length === 1 ? 0.6 : 0.15, hits }
}

export const DAY_MS = 86_400_000
/** A grant or RFP whose deadline passed up to this long ago is still a target (owner, 2026-12-22): sell to the winner, or the next round. */
export const AFTER_AWARD_DAYS = 365

/** Where a deadline puts a grant or RFP: open, after the award (passed up to a year ago), or out of the score (older). */
export function deadlineStage(deadline: Date | null, now: Date): DeadlineStage | 'expired' {
  if (!deadline || deadline.getTime() >= now.getTime()) return 'open'
  return (now.getTime() - deadline.getTime()) / DAY_MS <= AFTER_AWARD_DAYS ? 'after_award' : 'expired'
}
