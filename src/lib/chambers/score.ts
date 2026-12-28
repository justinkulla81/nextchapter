import { logScale, type FitScore, type ScorePart } from '@/lib/geo/partner-scoring'
import { shortPage, type SiteSignals, type SiteStatus } from './site-read'

/**
 * The chamber lead score (0-100), version 2 (owner, 2026-12-22: "Funding shouldn't just be revenue ... how many member orgs ...
 * competitors not just job boards ... do they work with workforce dev / rapid response ... efforts to attract businesses, talent
 * ... chambers that say they care about unemployment and AI ... if they put out or won related RFPs"). Twelve parts, each with
 * a label, points and a plain-English note saying why, in the partner fit score's shape (FitScoreBadge, the chamber list's parts row).
 * Area figures are ranked against every other chamber's area (a percentile). A part with no data scores half its points and is
 * marked unknown. Pure: refresh.ts feeds it.
 *
 * The weights and why (they total 100):
 *  - Funding 15: money to buy with. The chamber's own revenue (6 of 15), the area's unemployment rate and its state's weekly
 *    jobless claims trend (3: high or rising unemployment is what unlocks dislocated-worker and rapid response money), its state's
 *    WIOA allotment per worker (2), open bids and grants in its state (2) and AI and workforce grant money we have on file there (2).
 *  - Layoffs 12: the need itself; laid-off professionals are who NextChapter serves.
 *  - Members 10: a chamber sells to and through its members; more member employers, more reach and more dues to spend.
 *  - RFPs and grants 10: proof it spends on this. It put out a related RFP, or won a related grant (workforce, talent, DOL, EDA).
 *  - Workforce partner 8: it already works with the workforce board, a job center or rapid response, so a layoff program fits.
 *  - Attraction 8: it attracts businesses (runs economic development) and talent; NextChapter's job board and relocation pages feed both.
 *  - AI exposure 8: the area's jobs in sectors AI can already do part of: tomorrow's layoffs.
 *  - Says it cares 7: its own site talks about AI and the future of work, unemployment or job loss, or innovation, so the pitch lands.
 *  - Size 7: the labor force it can reach.
 *  - Hiring 6: open professional jobs in the area, the other half of the job board.
 *  - Competitors 6: a job board or talent tool it already pays for (a switch prospect and proof it buys) scores highest; chamber
 *    software (GrowthZone, MemberClicks, ...) is an integration point, not a competitor, and scores neutral.
 *  - Relocation pull 3: net migration; lowered from 10 because attraction now reads the chamber's own efforts.
 */

export const CHAMBER_WEIGHTS = {
  funding: 15, layoffs: 12, members: 10, rfps: 10, workforce: 8, attraction: 8, ai: 8, mission: 7, size: 7, hiring: 6, competitors: 6, relocation: 3,
} as const

export interface ChamberAwardSignal { title: string; amount: number | null; date: string | null; agency: string | null; url: string; related: boolean }
export interface CrmRfpSignal { title: string; url: string | null }

export interface ChamberSignals {
  /** The area the figures describe: the metro, else the county, else (a statewide chamber) the state. */
  regionLabel: string | null
  layoffs: { workers: number | null; per1k: number } | null
  hiringPer1k: number | null
  aiShare: number | null
  migrationPer1k: number | null
  migrationYear: number | null
  laborForce: number | null
  /** The chamber's own revenue from its latest IRS filing; 0 for a 990-N filer (under $50,000). Null when not in the IRS file. */
  revenue: number | null
  /** The area's unemployment rate (percent, labor-force weighted over its counties). */
  unemploymentRate: number | null
  /** The state's initial jobless claims, last four weeks against a year ago (0.18 = up 18%). Undefined when claims are not loaded. */
  claims: { state: string; change: number | null; last4: number } | null | undefined
  /** The state's WIOA adult, dislocated worker and youth allotment, and per labor-force worker. */
  wioa: { state: string; dollars: number; perWorker: number; year: string } | null
  /** Open bids from the state's workforce boards and open state grants we track; `local`: one from the chamber's own area board. */
  openBids: { count: number; local: string | null; example: string | null }
  /** AI and workforce grant or retraining money filed in the CRM for the state: how many, how many about AI, and one example. */
  stateGrants: { count: number; ai: number; example: string | null }
  /** A competitor job board it runs, from our competitor board list. */
  ownBoard: { url: string } | null
  /** The chamber's own website: what it said, or why it was not read. */
  site: { status: SiteStatus | 'not-read' | 'no-website'; signals: SiteSignals | null }
  /** It is the area's economic development org too (matched to an EDO record or its site says so). */
  combined: boolean
  /** Federal grants it won (USAspending), undefined when not read yet. */
  awards: ChamberAwardSignal[] | undefined
  /** RFPs it issued, from the CRM (RFP contact notes on people at its CRM organization). */
  crmRfps: CrmRfpSignal[]
}

/** Sorted figures of every chamber area, for percentiles. */
export interface ChamberDistributions { layoffs: number[]; hiring: number[]; ai: number[]; relocation: number[]; unemployment: number[]; wioa: number[] }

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
export const money = (v: number) => (v >= 1e9 ? `$${n1(v / 1e9)}B` : v >= 1e6 ? `$${n1(v / 1e6)}M` : v >= 1000 ? `$${n0(Math.round(v / 1000))}k` : `$${n0(v)}`)
const rank = (f: number) => (f >= 0.5 ? `higher than ${pctOf(f)} of chamber areas` : `lower than ${pctOf(1 - f)} of chamber areas`)
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const clip = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, t.lastIndexOf(' ', n) > n / 2 ? t.lastIndexOf(' ', n) : n)}…`)
const quote = (h: { phrase: string; page: string }) => `"${clip(h.phrase.replace(/^…|…$/g, '').trim(), 120)}" (${shortPage(h.page)})`

/** Why the website could not tell us something: the same words on every site-based part. */
function siteGap(s: ChamberSignals['site']): string {
  return s.status === 'no-website' ? 'no website on file'
    : s.status === 'not-read' ? 'website not read yet'
      : s.status === 'blocked' ? 'its website blocks automated readers'
        : s.status === 'robots' ? "its website's robots.txt asks readers to stay out"
          : 'its website did not load'
}

/** A rough member count from revenue, for chambers whose site does not say: dues are most of a small chamber's revenue. */
export function estimateMembers(revenue: number): number {
  return Math.round(revenue <= 1_000_000 ? revenue / 900 : 1_100 + (revenue - 1_000_000) / 4_000)
}

export function scoreChamber(s: ChamberSignals, d: ChamberDistributions): FitScore {
  const W = CHAMBER_WEIGHTS
  const where = s.regionLabel ? ` in ${s.regionLabel}` : ''
  const site = s.site.status === 'ok' ? s.site.signals : null
  const parts: ScorePart[] = []

  // ── Funding ─────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const bits: { w: number; f: number | null; note: string }[] = []
    const revFrac = s.revenue == null ? null : s.revenue <= 0 ? 0 : logScale(s.revenue, 50_000, 10_000_000) ?? 0
    bits.push({ w: 6, f: revFrac, note: s.revenue == null ? 'revenue not known (not matched to an IRS filing)' : s.revenue <= 0 ? 'files the short 990-N (revenue under $50,000)' : `${money(s.revenue)} revenue in its latest IRS filing` })
    const ur = s.unemploymentRate != null ? percentile(d.unemployment, s.unemploymentRate) : null
    const cl = s.claims ? (s.claims.change == null ? null : Math.min(1, Math.max(0, (s.claims.change + 0.1) / 0.4))) : null
    const unFrac = ur == null && cl == null ? null : ur == null ? cl : cl == null ? ur : (ur * 2 + cl) / 3
    const claimsNote = s.claims === undefined ? '' : s.claims == null ? '' : s.claims.change == null ? `; ${n0(s.claims.last4)} new jobless claims in ${s.claims.state} in the last 4 weeks`
      : `; ${s.claims.state} jobless claims ${s.claims.change >= 0 ? 'up' : 'down'} ${pctOf(Math.abs(s.claims.change))} on a year ago`
    bits.push({ w: 3, f: unFrac, note: s.unemploymentRate != null ? `unemployment ${n1(s.unemploymentRate)}%${where} (${rank(ur!)})${claimsNote}` : `no unemployment rate for the area${claimsNote}` })
    const wf = s.wioa ? percentile(d.wioa, s.wioa.perWorker) : null
    bits.push({ w: 2, f: wf, note: s.wioa ? `${money(s.wioa.dollars)} federal WIOA job-training money for ${s.wioa.state} in ${s.wioa.year} ($${n1(s.wioa.perWorker)} per worker, ${wf! >= 0.5 ? `more than ${pctOf(wf!)} of states` : `less than ${pctOf(1 - wf!)} of states`})` : 'no WIOA allotment on file for the state' })
    const bf = s.openBids.local ? 1 : Math.min(1, s.openBids.count / 5)
    bits.push({ w: 2, f: bf, note: s.openBids.local ? `open bid from its own workforce board: ${s.openBids.local}` : s.openBids.count ? `${s.openBids.count} open workforce ${s.openBids.count === 1 ? 'bid or grant' : 'bids or grants'} in the state (${s.openBids.example})` : 'no open workforce bids or grants in the state on file' })
    const gf = Math.min(1, (s.stateGrants.count + s.stateGrants.ai) / 6)
    bits.push({ w: 2, f: gf, note: s.stateGrants.count ? `${s.stateGrants.count} workforce or retraining grant programs on file for the state${s.stateGrants.ai ? `, ${s.stateGrants.ai} about AI` : ''} (e.g. ${s.stateGrants.example})` : 'no AI or workforce grant money on file for the state' })
    const total = bits.reduce((t, b) => t + b.w, 0)
    const frac = bits.reduce((t, b) => t + b.w * (b.f ?? NEUTRAL), 0) / total
    parts.push(part('funding', 'Funding', W.funding, frac, cap(bits.map((b) => b.note).join('; '))))
  }

  // ── Layoffs ─────────────────────────────────────────────────────────────────────────────────────────────────────
  if (s.layoffs) {
    const f = s.layoffs.workers === 0 ? 0 : percentile(d.layoffs, s.layoffs.per1k)
    parts.push(part('layoffs', 'Layoffs', W.layoffs, f,
      s.layoffs.workers === 0 ? `No WARN layoff notices${where} in the last 12 months`
        : `${s.layoffs.workers != null ? `${n0(s.layoffs.workers)} workers in WARN notices` : 'WARN layoffs'}${where} in the last 12 months, ${n1(s.layoffs.per1k)} per 1,000 workers: ${rank(f)}`))
  } else parts.push(part('layoffs', 'Layoffs', W.layoffs, null, 'No layoff figure for this area'))

  // ── Members ─────────────────────────────────────────────────────────────────────────────────────────────────────
  if (site?.members) {
    parts.push(part('members', 'Members', W.members, logScale(site.members.count, 50, 2500) ?? 0, `${n0(site.members.count)} members, from its website: ${quote(site.members)}`))
  } else if (s.revenue != null && s.revenue > 0) {
    const est = estimateMembers(s.revenue)
    parts.push(part('members', 'Members', W.members, logScale(est, 50, 2500) ?? 0,
      `Estimate: about ${n0(est)} members from its ${money(s.revenue)} revenue (${site ? 'its website does not give a count' : siteGap(s.site)})`))
  } else parts.push(part('members', 'Members', W.members, null, `Member count not known (${site ? 'its website does not give one' : siteGap(s.site)}, and no revenue figure)`))

  // ── RFPs and grants ─────────────────────────────────────────────────────────────────────────────────────────────
  {
    const relatedAwards = (s.awards ?? []).filter((a) => a.related)
    const otherAwards = (s.awards ?? []).filter((a) => !a.related)
    const siteAwards = site?.awards ?? []
    const rfps = [...(site?.rfps ?? []).map((r) => ({ title: r.title, url: r.url, related: r.related, from: 'its website' })), ...s.crmRfps.map((r) => ({ title: r.title, url: r.url, related: true, from: 'the CRM' }))]
    const relRfp = rfps.filter((r) => r.related)
    let f = 0
    const notes: string[] = []
    const aw = (a: ChamberAwardSignal) => `${a.amount != null ? `${money(a.amount)} ` : ''}${a.agency ? `${a.agency} ` : ''}grant${a.date ? ` (${a.date.slice(0, 4)})` : ''}: ${a.title.slice(0, 90)} ${a.url}`
    if (relatedAwards.length) { f += 0.6; notes.push(`won ${relatedAwards.length} related federal grant${relatedAwards.length > 1 ? 's' : ''}: ${aw(relatedAwards[0])}`) }
    else if (siteAwards.some((a) => a.related)) { const a = siteAwards.find((x) => x.related)!; f += 0.5; notes.push(`says it won a related grant: ${quote(a)}`) }
    if (relRfp.length) { f += 0.6; notes.push(`put out a related RFP: ${relRfp[0].title}${relRfp[0].url ? ` ${relRfp[0].url}` : ''} (from ${relRfp[0].from})`) }
    else if (rfps.length) { f += 0.3; notes.push(`puts out RFPs (latest: ${rfps[0].title}, not about talent or workforce)`) }
    if (!relatedAwards.length && otherAwards.length) { f += 0.25; notes.push(`won ${otherAwards.length} other federal grant${otherAwards.length > 1 ? 's' : ''}: ${aw(otherAwards[0])}`) }
    else if (!relatedAwards.length && !siteAwards.some((a) => a.related) && siteAwards.length) { f += 0.2; notes.push(`says it won a grant: ${quote(siteAwards[0])}`) }
    const known = s.awards !== undefined || !!site
    parts.push(part('rfps', 'RFPs and grants', W.rfps, known ? Math.min(1, f) : null,
      notes.length ? cap(notes.join('; ')) : known ? `No related RFP or grant found (federal grants checked${site ? '; its website shows none' : `; ${siteGap(s.site)}`})` : 'Not checked yet'))
  }

  // ── Workforce partner ───────────────────────────────────────────────────────────────────────────────────────────
  if (site) {
    const w = site.workforce
    parts.push(part('workforce', 'Workforce partner', W.workforce, w ? (w.level === 'board' ? 1 : 0.6) : 0.15,
      w ? `${w.level === 'board' ? 'Works with the workforce system (board, job center or rapid response)' : 'Talks about workforce programs'}: ${quote(w)}`
        : 'Its website does not mention the workforce board, a job center, rapid response or workforce programs'))
  } else parts.push(part('workforce', 'Workforce partner', W.workforce, null, `Not known: ${siteGap(s.site)}`))

  // ── Attraction ──────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const biz = s.combined ? 1 : site ? (site.runsEdo ? 1 : site.businessAttraction ? 0.6 : 0) : null
    const tal = site ? (site.talentAttraction || site.talentVendors.length ? 1 : 0) : null
    const bizNote = s.combined ? `business: it is the area's economic development org${site?.runsEdo ? ` (${quote(site.runsEdo)})` : ''}`
      : site?.runsEdo ? `business: runs economic development, ${quote(site.runsEdo)}` : site?.businessAttraction ? `business: ${quote(site.businessAttraction)}` : site ? 'business: no business attraction seen' : null
    const talNote = site ? (site.talentAttraction ? `talent: ${quote(site.talentAttraction)}` : site.talentVendors.length ? `talent: uses ${site.talentVendors[0].vendor}` : 'talent: no talent attraction seen') : null
    const frac = biz == null && tal == null ? null : ((biz ?? NEUTRAL) + (tal ?? NEUTRAL)) / 2
    parts.push(part('attraction', 'Attraction', W.attraction, frac, frac == null ? `Not known: ${siteGap(s.site)}` : cap([bizNote, talNote ?? `talent: not known (${siteGap(s.site)})`].filter(Boolean).join('; '))))
  }

  // ── AI exposure ─────────────────────────────────────────────────────────────────────────────────────────────────
  parts.push(s.aiShare != null
    ? part('ai', 'AI exposure', W.ai, percentile(d.ai, s.aiShare), `${pctOf(s.aiShare)} of private-sector jobs${where} are in sectors AI can already do part of: ${rank(percentile(d.ai, s.aiShare))}`)
    : part('ai', 'AI exposure', W.ai, null, 'No sector employment figures for this area'))

  // ── Says it cares ───────────────────────────────────────────────────────────────────────────────────────────────
  if (site) {
    const t = site.themes
    const f = (t.ai ? 3 : 0) / 7 + (t.unemployment ? 2.5 : 0) / 7 + (t.innovation ? 1.5 : 0) / 7
    const notes = [t.ai && `AI or the future of work: ${quote(t.ai)}`, t.unemployment && `unemployment or job loss: ${quote(t.unemployment)}`, t.innovation && `innovation: ${quote(t.innovation)}`].filter(Boolean)
    parts.push(part('mission', 'Says it cares', W.mission, f, notes.length ? cap(notes.join('; ')) : 'Its website does not talk about AI, the future of work, unemployment or innovation'))
  } else parts.push(part('mission', 'Says it cares', W.mission, null, `Not known: ${siteGap(s.site)}`))

  // ── Size, hiring, competitors, relocation ───────────────────────────────────────────────────────────────────────
  parts.push(s.laborForce != null && s.laborForce > 0
    ? part('size', 'Size', W.size, logScale(s.laborForce, 10_000, 3_000_000) ?? 0, `${n0(s.laborForce)} people in the labor force${where}`)
    : part('size', 'Size', W.size, null, 'No labor force figure for this area'))

  parts.push(s.hiringPer1k != null
    ? part('hiring', 'Hiring', W.hiring, percentile(d.hiring, s.hiringPer1k), `${n1(s.hiringPer1k)} open professional jobs per 1,000 white-collar workers${where}: ${rank(percentile(d.hiring, s.hiringPer1k))}`)
    : part('hiring', 'Hiring', W.hiring, null, 'Open professional jobs are counted for metro areas only; this chamber is outside one'))

  {
    const jb = s.ownBoard ? `runs a job board (${s.ownBoard.url})` : site?.jobBoards[0] ? `uses ${site.jobBoards[0].vendor} for jobs (${shortPage(site.jobBoards[0].page)})` : null
    const tv = site?.talentVendors[0] ? `pays for talent attraction (${site.talentVendors[0].vendor})` : null
    const sw = site?.software.length ? `chamber software: ${site.software.map((x) => x.vendor).join(', ')} (an integration point for us, not a competitor)` : null
    const f = jb ? 1 : tv ? 0.8 : sw ? 0.5 : site ? 0.4 : null
    const note = jb ? `${cap(jb)}: a switch prospect, and proof it pays for this${sw ? `; ${sw}` : ''}`
      : tv ? `${cap(tv)}: proof it buys talent tools${sw ? `; ${sw}` : ''}`
        : sw ? cap(sw) : site ? 'No job board, talent tool or chamber software seen: an open field' : `No competitor job board on file; ${siteGap(s.site)}`
    parts.push(part('competitors', 'Competitors', W.competitors, f, note))
  }

  parts.push(s.migrationPer1k != null
    ? part('relocation', 'Relocation pull', W.relocation, percentile(d.relocation, s.migrationPer1k),
      `${s.migrationPer1k >= 0 ? 'Net gain' : 'Net loss'} of ${n1(Math.abs(s.migrationPer1k))} residents per 1,000 from other US counties${s.migrationYear ? ` in ${s.migrationYear}` : ''}${where}: ${rank(percentile(d.relocation, s.migrationPer1k))}`)
    : part('relocation', 'Relocation pull', W.relocation, null, 'No migration figures for this area'))

  const total = Math.round(parts.reduce((t, p) => t + p.points, 0) * 10) / 10
  const coverage = Math.round((parts.filter((p) => p.known).reduce((t, p) => t + p.max, 0) / 100) * 100) / 100
  return { total, coverage, parts }
}

/** One line for a list: the two parts that earned the most against their maximum. */
export function scoreReason(s: FitScore): string {
  return [...s.parts].filter((p) => p.known && p.max > 0).sort((a, b) => b.points / b.max - a.points / a.max || b.max - a.max).slice(0, 2).map((p) => p.note).join('; ')
}
