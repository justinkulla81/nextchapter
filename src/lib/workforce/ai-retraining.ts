// The AI and retraining layer for economic development organizations and workforce boards (One Louisville, 2026-12-21). The story
// it makes visible: AI is reshaping white-collar work, so layoffs elsewhere become recruits here when people get a short retraining
// path to a local job. Pure and client-safe: the stored figures (the region's open jobs by occupation, O*NET similarity, BLS OEWS
// metro employment, the Anthropic Economic Index) come in as plain rows and everything here is worked out from them. No model call,
// and no hand-kept table: similar occupations come from O*NET (OccupationSimilarity), a layoff's roles from the BLS staffing pattern,
// and the retraining option from the organization's own Education Hub catalog. Server reads: ./ai-retraining-data.ts.
//
// White-collar is SOC major groups 11 to 29 at every level (CLAUDE.md, "Jobs report scope"). Every-occupation figures are secondary
// and labeled as such, never blended into a white-collar number.

import { AI_EXPOSURE_SOURCE, bandOf, BAND_LABEL, scorePercent, type ExposureBand, type ExposureMap } from '@/lib/skills/ai-exposure'
import { occupationTitle } from '@/lib/demo/louisville-talent'
import { FUNCTION_SOC_GROUP } from '@/lib/seo/topics'
import { REGIONS, regionBoardPath } from '@/lib/regions/regions'
import { RETRAINING_SEAT_USD } from './rapid-onboarding-shared'

export { RETRAINING_SEAT_USD }
/** Posted-pay comparisons need this many paid postings on each side (the AI market's rule, src/lib/skills/ai-market.ts). */
export const PAY_MIN_PER_SIDE = 30
/** A course longer than this is not "a short retraining option". */
export const SHORT_COURSE_MAX_HOURS = 120
/** Similar occupations below this O*NET similarity are not offered as a next step. */
export const MIN_SIMILARITY = 0.6
export const NEXT_STEP_TARGETS = 3

const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
export const isWhiteCollar = (soc6: string) => {
  const g = Number(soc6.slice(0, 2))
  return g >= 11 && g <= 29
}

/** "Claims adjusters, examiners, and investigators" → "claims adjusters". Same rule as the industry kit's roleName. */
export function shortRole(soc6: string, fallback?: string | null): string {
  const t = occupationTitle(soc6)
  const full = t === soc6 && fallback ? fallback : t
  return full.split(',')[0].replace(/\s+and\s+all other$/i, '').replace(/,?\s*all other$/i, '').toLowerCase()
}

// ── What the stored figures carry ────────────────────────────────────────

/** Per six-digit SOC: live openings, those whose full text was read, and of those the ones asking for a specific AI skill. */
export type AiBySoc = Record<string, { full: number; ai: number }>
/** Posted pay on full-text white-collar openings: asks for an AI skill against no AI mention at all (annualized midpoints). */
export interface AiPay { nAi: number; medAi: number | null; nBase: number; medBase: number | null }
/** O*NET similar occupations kept for the region (open jobs only), per source SOC, best first. */
export type SimilarBySoc = Record<string, { soc: string; score: number; shared: string[] }[]>

/** BLS OEWS employment for one occupation in the metro (OccupationWage, areaType METRO). */
export interface MetroOccupation { soc6: string; employment: number | null; median: number | null }

// ── "AI and your workforce" ──────────────────────────────────────────────

export interface AiWorkforceInput {
  regionName: string
  /** BLS OEWS metro rows and their year. */
  oews: { year: number | null; rows: MetroOccupation[] }
  exposure: ExposureMap
  openBySoc: Record<string, number>
  aiBySoc: AiBySoc | null
  aiPay: AiPay | null
  /** When the region's open jobs were counted (the stored figure's builtAt). */
  jobsAt: string | null
}

export interface AiWorkforce {
  regionName: string
  headline: { value: string; label: string; why: string } | null
  employment: {
    year: number | null
    /** White-collar employment in occupations with an OEWS figure and an exposure score. */
    measured: number
    /** White-collar employment with an OEWS figure but no exposure score. */
    unmeasured: number
    bands: Record<ExposureBand, { jobs: number; share: number }>
    /** Major groups (11-29) with OEWS metro figures, and those not loaded, so the page says what the share covers. */
    groupsCovered: string[]
    groupsMissing: string[]
  } | null
  top: { soc6: string; title: string; employment: number; median: number | null; open: number; score: number | null; band: ExposureBand | null }[]
  openings: {
    whiteCollar: number
    /** White-collar openings whose full text was read, and those of them that ask for a specific AI skill. */
    read: number
    askAi: number
    bands: Record<ExposureBand, number>
    /** Secondary frame, labeled: every occupation. */
    allOccupations: { open: number; read: number; askAi: number }
  } | null
  pay: { medAi: number; medBase: number; nAi: number; nBase: number; gapPct: number } | null
  sources: { label: string; text: string }[]
}

export const SOC_GROUP_LABEL: Record<string, string> = {
  '11': 'management', '13': 'business and financial', '15': 'computer and math', '17': 'architecture and engineering', '19': 'science',
  '21': 'community and social service', '23': 'legal', '25': 'education', '27': 'arts, design and media', '29': 'health care practitioners',
}
const WC_GROUPS = Object.keys(SOC_GROUP_LABEL)

const emptyBands = <T,>(v: () => T): Record<ExposureBand, T> => ({ high: v(), some: v(), little: v() })
const pctText = (x: number) => `${Math.round(x * 100)}%`
const dayText = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)) : 'the latest daily count')

export function buildAiWorkforce(i: AiWorkforceInput): AiWorkforce {
  // Employment (BLS OEWS metro), white-collar only.
  const wc = i.oews.rows.filter((r) => isWhiteCollar(r.soc6) && (r.employment ?? 0) > 0)
  let employment: AiWorkforce['employment'] = null
  if (wc.length) {
    const bands = emptyBands(() => ({ jobs: 0, share: 0 }))
    let unmeasured = 0
    for (const r of wc) {
      const e = i.exposure.get(r.soc6)
      if (e) bands[bandOf(e.score)].jobs += r.employment!
      else unmeasured += r.employment!
    }
    const measured = bands.high.jobs + bands.some.jobs + bands.little.jobs
    for (const b of Object.values(bands)) b.share = measured ? b.jobs / measured : 0
    const covered = new Set(wc.map((r) => r.soc6.slice(0, 2)))
    employment = { year: i.oews.year, measured, unmeasured, bands, groupsCovered: WC_GROUPS.filter((g) => covered.has(g)), groupsMissing: WC_GROUPS.filter((g) => !covered.has(g)) }
  }

  const top = [...wc]
    .sort((a, b) => (b.employment ?? 0) - (a.employment ?? 0))
    .slice(0, 10)
    .map((r) => {
      const e = i.exposure.get(r.soc6)
      return { soc6: r.soc6, title: shortRole(r.soc6, e?.title), employment: r.employment!, median: r.median, open: i.openBySoc[r.soc6] ?? 0, score: e?.score ?? null, band: e ? bandOf(e.score) : null }
    })

  // Openings (NextChapter's board, the region's live public postings).
  let openings: AiWorkforce['openings'] = null
  const socs = Object.keys(i.openBySoc)
  if (socs.length) {
    const bands = emptyBands(() => 0)
    let whiteCollar = 0, read = 0, askAi = 0, allOpen = 0, allRead = 0, allAi = 0
    for (const s of socs) {
      const n = i.openBySoc[s]
      const a = i.aiBySoc?.[s]
      allOpen += n
      allRead += a?.full ?? 0
      allAi += a?.ai ?? 0
      if (!isWhiteCollar(s)) continue
      whiteCollar += n
      read += a?.full ?? 0
      askAi += a?.ai ?? 0
      const e = i.exposure.get(s)
      if (e) bands[bandOf(e.score)] += n
    }
    openings = { whiteCollar, read, askAi, bands, allOccupations: { open: allOpen, read: allRead, askAi: allAi } }
  }

  const p = i.aiPay
  const pay = p && p.medAi && p.medBase && p.nAi >= PAY_MIN_PER_SIDE && p.nBase >= PAY_MIN_PER_SIDE
    ? { medAi: p.medAi, medBase: p.medBase, nAi: p.nAi, nBase: p.nBase, gapPct: (p.medAi - p.medBase) / p.medBase }
    : null

  let headline: AiWorkforce['headline'] = null
  if (employment?.measured) {
    const h = employment.bands.high.share
    const topHigh = top.filter((t) => t.band === 'high').slice(0, 2).map((t) => t.title)
    headline = {
      value: pctText(h),
      label: `of ${i.regionName}’s white-collar jobs are in occupations where AI already does a large share of the tasks`,
      why: `${n0(employment.bands.high.jobs)} of ${n0(employment.measured)} jobs, ${employment.year ?? 'latest'} BLS figures for the metro.${topHigh.length ? ` The largest of them here: ${topHigh.join(' and ')}.` : ''} It measures AI use seen at work now, not a forecast of job loss.`,
    }
  }

  const sources = [
    employment ? { label: 'Jobs by occupation', text: `U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics, May ${employment.year ?? ''}, ${i.regionName} metro area.`.replace(' ,', ',') } : null,
    { label: 'AI exposure', text: `${AI_EXPOSURE_SOURCE.name} observed exposure by occupation, released ${AI_EXPOSURE_SOURCE.released} (CC-BY). Share of a job’s tasks AI is already used for at work; not a forecast of job loss.` },
    openings ? { label: 'Open jobs and AI skills', text: `NextChapter job board: the region’s live public postings on ${dayText(i.jobsAt)}. AI skill = the full posting text names a specific AI skill.` } : null,
    pay ? { label: 'Pay', text: `Posted pay (annualized midpoint) on the same postings: those asking for an AI skill against those with no AI mention, ${PAY_MIN_PER_SIDE} or more paid postings on each side. Advertised pay, not what anyone is paid.` } : null,
  ].filter((s): s is { label: string; text: string } => !!s)

  return { regionName: i.regionName, headline, employment, top, openings, pay, sources }
}

/** The section as figures for the year's PDF (annual-report.ts): one label, the number, its source. */
export function aiAnnualFigures(a: AiWorkforce): { label: string; value: string; source: string }[] {
  const src = (label: string) => a.sources.find((s) => s.label === label)?.text ?? ''
  const out: { label: string; value: string; source: string }[] = []
  if (a.employment?.measured) {
    for (const b of ['high', 'some', 'little'] as const) {
      out.push({ label: `White-collar jobs in ${BAND_LABEL[b].toLowerCase()} AI-exposure occupations`, value: `${pctText(a.employment.bands[b].share)} (${n0(a.employment.bands[b].jobs)})`, source: `${src('Jobs by occupation')} ${src('AI exposure')}` })
    }
  }
  if (a.openings?.read) out.push({ label: 'Open white-collar jobs asking for an AI skill', value: `${pctText(a.openings.askAi / a.openings.read)} (${n0(a.openings.askAi)} of ${n0(a.openings.read)} read in full)`, source: src('Open jobs and AI skills') })
  if (a.pay) out.push({ label: 'Posted pay, AI-skill jobs against the rest', value: `${a.pay.gapPct >= 0 ? '+' : ''}${pctText(a.pay.gapPct)}`, source: src('Pay') })
  return out
}

// ── A layoff's next step ─────────────────────────────────────────────────

export interface CatalogItem {
  id: string
  title: string
  provider: string | null
  hours: number | null
  skills: string[]
  functions: string[]
  url: string | null
}

export interface NextStepTarget {
  soc: string
  title: string
  open: number
  /** The affected role it is a step from. */
  from: { soc: string; title: string }
  /** The same occupation as the affected role (the work itself is open here). */
  same: boolean
  /** What the two share, from O*NET, at most two. */
  shared: string[]
  band: ExposureBand | null
}

export interface Retraining { id: string; title: string; provider: string | null; hours: number | null; url: string | null; reason: string }

export interface NextStep {
  /** The affected roles considered, largest first, with their exposure. */
  affected: { soc: string; title: string; band: ExposureBand | null }[]
  targets: NextStepTarget[]
  open: number
  /** True when one of the main affected roles is highly AI-exposed. */
  aiExposed: boolean
  retraining: Retraining | null
  /** "industry" (the industry's BLS staffing pattern) or "role" (the person's own occupation). */
  basis: 'industry' | 'role'
}

const AI_SKILL = /\b(ai|a\.i\.|generative|genai|prompt|machine learning|llm|chatgpt|copilot)\b/i
const JOB_SEARCH = /\b(interview|résumé|resume|networking|job search)\b/i

/** The functions a SOC major group maps to (the inverse of the board's function → SOC group map). */
const functionsForGroup = (g: string) => Object.entries(FUNCTION_SOC_GROUP).filter(([, v]) => v === g).map(([k]) => k.toLowerCase())

/**
 * A short retraining option from the organization's own catalog (Education Hub). Derived, never hand-kept: an AI course when the
 * role is highly AI-exposed, else a course for the target's function; courses with no skills, job-search workshops and courses over
 * 120 hours are left out. The shortest wins a tie.
 */
export function pickRetraining(catalog: CatalogItem[], a: { aiExposed: boolean; targetSocs: string[]; roleTitle: string }): Retraining | null {
  const fns = new Set(a.targetSocs.flatMap((s) => functionsForGroup(s.slice(0, 2))))
  const scored = catalog
    .filter((c) => c.skills.length > 0 && !c.skills.every((s) => JOB_SEARCH.test(s)) && (c.hours == null || c.hours <= SHORT_COURSE_MAX_HOURS))
    .map((c) => {
      const ai = c.skills.some((s) => AI_SKILL.test(s)) || AI_SKILL.test(c.title)
      const fnHit = c.functions.some((f) => fns.has(f.toLowerCase()))
      const score = (a.aiExposed && ai ? 3 : 0) + (fnHit ? 2 : 0) + (c.functions.length === 0 ? 0.5 : 0)
      const reason = a.aiExposed && ai
        ? `AI already does a large share of the tasks in ${a.roleTitle} work, so it builds the AI skills employers ask for.`
        : fnHit ? `For ${c.functions.filter((f) => fns.has(f.toLowerCase())).join(' and ').toLowerCase()} roles like the ones open here.` : 'Builds skills the open roles here use.'
      return { c, score, reason }
    })
    .filter((x) => x.score >= 2)
    .sort((x, y) => y.score - x.score || (x.c.hours ?? 999) - (y.c.hours ?? 999) || x.c.title.localeCompare(y.c.title))
  const best = scored[0]
  return best ? { id: best.c.id, title: best.c.title, provider: best.c.provider, hours: best.c.hours, url: best.c.url, reason: best.reason } : null
}

/**
 * The next step for workers from a set of affected roles: 2-3 occupations with open jobs in the region, each the same work or an
 * O*NET-similar one, weighted by how many of the affected workers hold the source role and how many jobs are open, and nudged
 * toward less exposed work when the source role is highly AI-exposed. Plus a short retraining option.
 */
export function nextStepFor(a: {
  affected: { soc: string; share: number }[]
  openBySoc: Record<string, number>
  similar: SimilarBySoc
  exposure: ExposureMap
  catalog: CatalogItem[]
  basis: NextStep['basis']
  limit?: number
}): NextStep {
  const band = (s: string) => {
    const e = a.exposure.get(s)
    return e ? bandOf(e.score) : null
  }
  const maxShare = Math.max(...a.affected.map((x) => x.share), 1e-9)
  const best = new Map<string, NextStepTarget & { score: number }>()
  for (const src of a.affected) {
    const srcBand = band(src.soc)
    const weight = 0.6 + 0.4 * (src.share / maxShare)
    const options = [{ soc: src.soc, score: 1, shared: [] as string[] }, ...(a.similar[src.soc] ?? []).filter((s) => s.score >= MIN_SIMILARITY)]
    for (const o of options) {
      const open = a.openBySoc[o.soc] ?? 0
      if (open <= 0) continue
      const tBand = band(o.soc)
      const lift = srcBand === 'high' && tBand && tBand !== 'high' ? 1.15 : 1
      const score = o.score * weight * (1 + Math.log10(1 + open) / 3) * lift
      const prev = best.get(o.soc)
      if (!prev || prev.score < score) {
        best.set(o.soc, { soc: o.soc, title: shortRole(o.soc, a.exposure.get(o.soc)?.title), open, from: { soc: src.soc, title: shortRole(src.soc, a.exposure.get(src.soc)?.title) }, same: o.soc === src.soc, shared: o.shared.slice(0, 2), band: tBand, score })
      }
    }
  }
  const targets = [...best.values()].sort((x, y) => y.score - x.score).slice(0, a.limit ?? NEXT_STEP_TARGETS).map(({ score: _s, ...t }) => t)
  const affected = a.affected.map((x) => ({ soc: x.soc, title: shortRole(x.soc, a.exposure.get(x.soc)?.title), band: band(x.soc) }))
  const aiExposed = affected.slice(0, 3).some((x) => x.band === 'high')
  // The retraining reason names a role the shown targets step from, so a nurse's card never cites another occupation's exposure.
  const sources = new Set(targets.map((t) => t.from.soc))
  const lead = affected.find((x) => x.band === 'high' && sources.has(x.soc)) ?? affected.find((x) => x.band === 'high') ?? affected[0]
  const retraining = pickRetraining(a.catalog, { aiExposed, targetSocs: targets.map((t) => t.soc), roleTitle: lead?.title ?? 'this' })
  return { affected, targets, open: targets.reduce((n, t) => n + t.open, 0), aiExposed, retraining, basis: a.basis }
}

/** The affected roles of a layoff: the industry's largest occupations (BLS staffing pattern), white-collar first. */
export function affectedFromPattern(pattern: { soc: string; share: number }[], limit = 6): { soc: string; share: number }[] {
  const wc = pattern.filter((p) => isWhiteCollar(p.soc))
  return [...wc, ...pattern.filter((p) => !isWhiteCollar(p.soc))].slice(0, limit)
}

/**
 * What two occupations share (O*NET knowledge or skill names, at most two), in plain words: "medicine and dentistry" or
 * "medicine and dentistry, plus psychology". The names can hold "and" themselves, so two are never joined with another "and".
 */
export function sharedText(shared: string[]): string {
  const xs = shared.map((x) => x.toLowerCase().trim()).filter(Boolean).slice(0, 2)
  return xs.join(', plus ')
}

/** "claims adjusters (22, the same work), loan officers (12) and insurance underwriters (7)" */
export function targetsText(targets: NextStepTarget[]): string {
  const t = targets.map((x) => `${x.title} (${n0(x.open)}${x.same ? ', the same work' : ''})`)
  return t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`
}

/** The card's one line: "Next step: 41 open Louisville jobs in 3 roles close to this work: ...". */
export function nextStepLine(s: NextStep, region: string): string {
  if (!s.targets.length) return `None of ${region}’s open jobs are in this work or work close to it today.`
  return `${n0(s.open)} open ${region} ${s.open === 1 ? 'job' : 'jobs'} in ${s.targets.length === 1 ? 'a role' : `${s.targets.length} roles`} close to this work: ${targetsText(s.targets)}.`
}

/** Why the targets were picked, in one sentence. */
export function nextStepWhy(s: NextStep): string {
  const src = s.basis === 'industry' ? 'the occupations this industry employs most (BLS staffing pattern)' : 'your occupation'
  // Only the roles the shown jobs step from: an exposed role with no target here would read as if it were about another job.
  const sources = new Set(s.targets.map((t) => t.from.soc))
  const exposed = s.affected.filter((a) => a.band === 'high' && sources.has(a.soc)).slice(0, 2).map((a) => a.title)
  return `Matched from ${src} to work with the most similar skills (O*NET) that has open jobs here now.${exposed.length ? ` AI already does a large share of the tasks in ${exposed.join(' and ')} work.` : ''}`
}

/** "AI tools for your job · 6 hours · NextChapter". No price: public pages never show one. */
export const retrainingText = (r: Retraining) => [r.title, r.hours ? `${r.hours} hours` : null, r.provider].filter(Boolean).join(' · ')

/** Staff only: what a seat costs. */
export const SEAT_PRICE_TEXT = `Offer it as a retraining seat: $${RETRAINING_SEAT_USD} for each person who starts, nothing for seats not used.`

/** The job search for a role in the region (the board's search by title and place). */
export function roleJobsHref(title: string, home: { city: string; state: string } | null): string {
  const q = new URLSearchParams({ q: title })
  if (home) q.set('loc', `${home.city}, ${home.state}`)
  return `/jobs?${q.toString()}`
}

/** The region job board an organization owns (src/lib/regions/regions.ts), or null. */
export function orgBoardHref(orgSlug: string): string | null {
  const r = REGIONS.find((x) => x.ownerSlug === orgSlug)
  return r ? regionBoardPath(r.slug) : null
}

// ── The member's own next step (the plan's first view) ───────────────────

export interface MemberNextStep {
  title: string
  why: string
  startLabel: string
  startHref: string
  whyDetail: string
  /** For the events. */
  targetSoc: string
  retrainingId: string | null
}

/**
 * The Home note for a member who came in through rapid response or a layoff landing page: the closest local role with open jobs,
 * and a retraining seat when their own role is highly AI-exposed. Null when nothing local fits (the note falls back to the usual).
 */
export function memberNextStep(s: NextStep, a: { region: string; orgName: string; home: { city: string; state: string } | null; startHref: (retrainingId: string) => string }): MemberNextStep | null {
  const t = s.targets[0]
  if (!t) return null
  const jobs = `${n0(t.open)} ${t.title} ${t.open === 1 ? 'job is' : 'jobs are'} open in ${a.region}`
  const close = t.same ? 'the same work you do' : `work close to yours${t.shared.length ? ` (both draw on ${sharedText(t.shared)})` : ''}`
  const detail = `We matched your occupation to similar work using O*NET skills and counted the open jobs in ${a.region} today.${s.aiExposed ? ' Your role is one where AI already does a large share of the tasks (Anthropic Economic Index), which is why a short course is offered.' : ''}`
  if (s.aiExposed && s.retraining) {
    return {
      title: `Your next step: ${t.title} jobs in ${a.region}, with a short course first`,
      why: `${jobs}, ${close}. ${a.orgName} offers you a retraining seat: ${retrainingText(s.retraining)}.`,
      startLabel: 'Start the course',
      startHref: a.startHref(s.retraining.id),
      whyDetail: detail,
      targetSoc: t.soc,
      retrainingId: s.retraining.id,
    }
  }
  return {
    title: `Your next step: ${t.title} jobs in ${a.region}`,
    why: `${jobs}, ${close}.`,
    startLabel: `See the ${n0(t.open)} ${t.open === 1 ? 'job' : 'jobs'}`,
    startHref: roleJobsHref(t.title, a.home),
    whyDetail: detail,
    targetSoc: t.soc,
    retrainingId: null,
  }
}

/** A member's band, for the event. */
export const exposureLabel = (b: ExposureBand | null, score: number | null) => (b && score != null ? `${BAND_LABEL[b]} (${scorePercent(score)})` : 'Not measured')
