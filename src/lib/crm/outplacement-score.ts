// The outplacement lead score (Outplacement sales pipeline), 0-100, built from what the owner says makes the best opportunity
// (2026-12-04): an immediate need; funding; more than one opportunity from the same buyer; several stakeholders we can contact;
// a need for software (white-collar workers); not too big or bureaucratic; high-level support (community, mayor, governor,
// corporate leadership); market data that supports the change. Bigger is not better and too small is bad too: a small-to-mid
// employer is the best buyer, because the giants already keep LHH, RiseSmart or Intoo on contract. Backlash in the news is
// pressure to act. A layoff date that has passed is a closing window, not an overdue task: it lowers the score.
//
// Pure: recompute-scores.ts gathers the inputs (outplacement-inputs.ts). Each part is a fraction of its weight, and the reasons
// come back in words.

import type { CrmLeadQuality, CompanySizeBand } from '@prisma/client'

const DAY = 86_400_000

export const OUTPLACEMENT_WEIGHTS = {
  size: 20, // not too big or bureaucratic, not too small to buy
  need: 15, // immediate need: the layoff is coming up or just happened
  stakeholders: 10, // named people we can contact there
  market: 10, // the area's data: layoffs, white-collar reach, worry about AI
  funding: 10, // money at the local workforce board: live programs for laid-off workers, an open RFP
  quality: 10, // the grade set on the lead
  support: 5, // high-level support: a mayor's, city's or governor's initiative, or backlash pushing leadership to act
  repeatBuyer: 5, // more than one opportunity from the same employer
  software: 5, // white-collar workers, who need what we sell
  backlash: 5, // coverage, most when it reads as backlash
  warmPath: 5, // someone we know there
} as const

const QUALITY: Record<CrmLeadQuality, number> = { A: 1, B: 0.7, C: 0.4, D: 0.1, UNGRADED: 0.4 }

/** Employer size fit. 201-5,000 employees is the best buyer; the giants already have a provider; the tiniest rarely buy. */
export const BAND_FIT: Record<CompanySizeBand, number> = {
  MICRO: 0.05, SMALL: 0.2, SMALL_MID: 0.6, MID: 1, MID_LARGE: 1, LARGE: 0.6, ENTERPRISE: 0.25, MEGA: 0.1,
}

const BAND_WORDS: Record<CompanySizeBand, string> = {
  MICRO: 'under 10 staff', SMALL: '11-50 staff', SMALL_MID: '51-200 staff', MID: '201-1,000 staff', MID_LARGE: '1,001-5,000 staff',
  LARGE: '5,001-20,000 staff', ENTERPRISE: '20,001-100,000 staff', MEGA: '100,000+ staff',
}

/** The big outplacement firms. A named one on the filing means the seat is taken. */
const BIG_PROVIDER = /\b(lhh|lee hecht|adecco|risesmart|randstad|intoo|gi group|right management|manpower|career partners international|keystone partners|challenger,? gray|careerminds)\b/i

export interface OutplacementScoreInput {
  quality: CrmLeadQuality
  /** Employer size band, when known (the company record, the size cache or the curated list). */
  sizeBand: CompanySizeBand | null
  /** Hiring profile, a stand-in for size when the band is unknown: postings opened in 12 months and states hiring in. */
  opened12mo: number | null
  hiringStates: number | null
  /** People cut in the layoff (the most recent notice), and how many states filed notices for the employer in a year. */
  layoffEmployees: number | null
  noticeStates: number
  /** The layoff's effective date (or the notice date when none). */
  layoffDate: Date | null
  /** 'white' / 'blue' when the coverage says which work is cut; null when it does not. */
  workCollar: string | null
  /** Other open outplacement leads for the same employer, and its notices in 12 months (several sites or rounds). */
  sameBuyerLeads: number
  notices12mo: number
  /** A promise to a person or a dated next step on the lead, which still counts as urgent. */
  nextStepDueAt: Date | null
  committedFollowUpAt: Date | null
  /** Outplacement vendor named on a filing, and the note when outplacement is offered with no vendor named. */
  outplacementProvider: string | null
  outplacementNote: string | null
  /** Headlines about the layoff in the last 120 days. */
  newsHeadlines: { headline: string; publisher: string | null }[]
  /** The local workforce board. Null when no board was found for the layoff. */
  board: {
    name: string
    /** 0-100+ partner fit (white-collar reach, layoffs in the area, contact details; over 100 with a warm CRM contact). */
    fitScore: number | null
    /** Best live initiative score at the board (0-100), and whether one serves laid-off or displaced workers. */
    initiativeScore: number | null
    servesDisplaced: boolean
    openBids: number
    /** A live initiative there backed by a mayor, city or county leadership; or by the governor statewide. */
    localLeaderBacked: boolean
    governorBacked: boolean
    /** Other layoffs at the board in 90 days (people), and news of local worry about AI. */
    otherLayoffs90d: number
    aiConcern: number
  } | null
  /** 0-1, from bestWarmPath. */
  warmPath: number
  contactCount: number
  now: Date
}

export interface OutplacementScore { score: number; parts: Record<keyof typeof OUTPLACEMENT_WEIGHTS, number>; providerFactor: number; why: string }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** Size band from the hiring profile when no band is known: a company hiring everywhere is big. Null when it says nothing
 *  either way (a light profile is not proof of a small company: many big employers' jobs are not in our data). */
export function inferredBand(opened12mo: number | null, hiringStates: number | null, noticeStates: number): CompanySizeBand | null {
  const o = opened12mo ?? 0, s = Math.max(hiringStates ?? 0, noticeStates * 3)
  if (o >= 3000 || s >= 35) return 'MEGA'
  if (o >= 1000 || s >= 20) return 'ENTERPRISE'
  if (o >= 300 || s >= 10) return 'LARGE'
  return null
}

/** Layoff size fit: 50-500 roles is the sweet spot. Under 25 rarely buys outplacement; thousands means a giant with a provider. */
export function layoffSizeFit(n: number | null): number {
  if (n == null || n <= 0) return 0.5
  if (n < 10) return 0.05
  if (n < 25) return 0.25
  if (n < 50) return 0.7
  if (n <= 500) return 1
  if (n <= 1000) return 0.7
  if (n <= 2500) return 0.4
  return 0.15
}

/** Need from the layoff date: best within 60 days ahead; once passed it fades over three months. */
export function layoffTiming(date: Date | null, now: Date): number {
  if (!date) return 0.3
  const days = (date.getTime() - now.getTime()) / DAY
  if (days > 120) return 0.5
  if (days > 60) return 0.8
  if (days >= 0) return 1
  if (days >= -30) return 0.6
  if (days >= -90) return 0.3
  if (days >= -180) return 0.1
  return 0
}

const BACKLASH = /\b(backlash|outrage|criticiz|criticis|slam|lawsuit|sued|sues|protest|anger|angry|fury|furious|blast|controvers|record (profit|revenue|earnings)|despite|ceo pay|bonus|buyback|replac\w* (by|with) ai|ai replac|ai-driven|blamed|scrutiny|investigat|petition|walkout|strike)\w*/i

const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`

export function scoreOutplacementLead(i: OutplacementScoreInput): OutplacementScore {
  const W = OUTPLACEMENT_WEIGHTS
  const reasons: [number, string][] = []
  const days = (d: Date) => Math.round((d.getTime() - i.now.getTime()) / DAY)

  // ── size: not too big or bureaucratic, not too small ──
  const band = i.sizeBand ?? inferredBand(i.opened12mo, i.hiringStates, i.noticeStates)
  const cutFit = layoffSizeFit(i.layoffEmployees)
  const sizeFrac = band ? 0.6 * BAND_FIT[band] + 0.4 * cutFit : cutFit
  const size = W.size * sizeFrac
  const sizeWords = [band ? `${i.sizeBand ? '' : 'about '}${BAND_WORDS[band]}` : null, i.layoffEmployees ? `${i.layoffEmployees} cut` : null].filter(Boolean).join(', ')
  reasons.push([size - W.size * 0.6, sizeFrac >= 0.8 ? `right size (${sizeWords})` : sizeFrac <= 0.35 ? `too big or too small (${sizeWords})` : `size ${sizeWords || 'unknown'}`])

  // ── immediate need: the layoff date, or a dated next step / promise on the lead, whichever is more urgent ──
  const layoffT = layoffTiming(i.layoffDate, i.now)
  const promise = [i.nextStepDueAt, i.committedFollowUpAt].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null
  const promiseT = promise ? (days(promise) <= 14 ? 1 : days(promise) <= 60 ? 0.5 : 0) : 0
  const need = W.need * Math.max(layoffT, promiseT)
  if (promise && promiseT > layoffT) reasons.push([need, days(promise) < 0 ? `follow-up overdue by ${n(-days(promise), 'day')}` : `follow-up due in ${n(days(promise), 'day')}`])
  else if (i.layoffDate) { const d = days(i.layoffDate); reasons.push([need - W.need * 0.5, d >= 0 ? `layoff in ${n(d, 'day')}` : `layoff ${n(-d, 'day')} ago`]) }

  // ── stakeholders we can contact ──
  const c = i.contactCount
  const stakeholders = W.stakeholders * (c >= 5 ? 1 : c >= 3 ? 0.75 : c === 2 ? 0.5 : c === 1 ? 0.3 : 0)
  reasons.push([stakeholders - W.stakeholders * 0.5, c === 0 ? 'no one named there' : `${n(c, 'stakeholder')} to contact`])

  // ── market data: the area's layoffs and white-collar reach (the board's fit), other layoffs there lately, worry about AI ──
  const b = i.board
  const marketFrac = b ? 0.6 * clamp01((b.fitScore ?? 50) / 100) + 0.25 * clamp01(b.otherLayoffs90d / 1000) + 0.15 * (b.aiConcern > 0 ? 1 : 0) : 0.3
  const market = W.market * marketFrac
  if (b && b.otherLayoffs90d >= 250) reasons.push([market, `${b.otherLayoffs90d.toLocaleString('en-US')} other layoffs nearby in 90 days`])

  // ── funding at the board ──
  const fundFrac = b ? clamp01(0.7 * clamp01((b.initiativeScore ?? 0) / 75) * (b.servesDisplaced ? 1 : 0.7) + 0.3 * (b.openBids > 0 ? 1 : 0)) : 0
  const funding = W.funding * fundFrac
  if (b && fundFrac >= 0.5) reasons.push([funding, `funded workforce board: ${b.name}${b.openBids > 0 ? ` (${n(b.openBids, 'open RFP')})` : ''}`])

  const quality = W.quality * (QUALITY[i.quality] ?? 0.4)
  if (i.quality !== 'UNGRADED') reasons.push([quality - W.quality * 0.5, `quality ${i.quality}`])

  // ── backlash (coverage, most when it reads as backlash) and high-level support ──
  const publishers = new Set(i.newsHeadlines.map((h) => (h.publisher ?? h.headline).toLowerCase())).size
  const backlashHits = i.newsHeadlines.filter((h) => BACKLASH.test(h.headline)).length
  const backlash = W.backlash * (backlashHits > 0 ? clamp01(0.7 + 0.15 * (backlashHits - 1)) : clamp01(publishers * 0.15))
  if (backlashHits > 0) reasons.push([backlash + 2, `backlash in the news (${n(backlashHits, 'headline')})`])
  const supportFrac = b?.localLeaderBacked ? 1 : b?.governorBacked ? 0.6 : backlashHits >= 3 ? 0.5 : 0
  const support = W.support * supportFrac
  if (b?.localLeaderBacked) reasons.push([support, 'mayor or city leadership backs workforce programs there'])
  else if (b?.governorBacked) reasons.push([support - 1, "governor's workforce initiative in the state"])

  // ── same buyer, more than once ──
  const more = Math.max(i.sameBuyerLeads, i.notices12mo - 1)
  const repeatBuyer = W.repeatBuyer * (more >= 2 ? 1 : more === 1 ? 0.6 : 0)
  if (more >= 1) reasons.push([repeatBuyer, `${n(more + 1, 'layoff')} from this employer`])

  // ── need for software: white-collar work ──
  const software = W.software * (i.workCollar === 'white' ? 1 : i.workCollar === 'blue' ? 0.2 : 0.5)
  if (i.workCollar === 'white') reasons.push([software, 'white-collar roles'])

  const warmPath = W.warmPath * clamp01(i.warmPath)
  if (i.warmPath >= 0.6) reasons.push([warmPath, 'warm path in'])

  // ── a provider: named on a filing (the seat is taken), outplacement already offered, or likely because the employer is a giant ──
  const likely = band === 'MEGA' ? 0.7 : band === 'ENTERPRISE' ? 0.8 : band === 'LARGE' ? 0.92 : 1
  const providerFactor = i.outplacementProvider && BIG_PROVIDER.test(i.outplacementProvider) ? 0.35
    : i.outplacementProvider ? 0.6 : i.outplacementNote ? 0.8 : likely
  if (i.outplacementProvider || i.outplacementNote) reasons.push([100, i.outplacementProvider ? `already has a provider (${i.outplacementProvider})` : 'outplacement already offered'])
  else if (likely <= 0.8) reasons.push([30, 'very large employer, likely has a provider already'])

  const parts = { size, need, stakeholders, market, funding, quality, support, repeatBuyer, software, backlash, warmPath }
  const total = Object.values(parts).reduce((s, x) => s + x, 0) * providerFactor
  const score = Math.round(total * 10) / 10
  const why = reasons.filter(([w]) => w !== 0).sort((a, z) => Math.abs(z[0]) - Math.abs(a[0])).slice(0, 5).map(([, t]) => t).join(' · ')
  return { score, parts, providerFactor, why: why.slice(0, 500) }
}
