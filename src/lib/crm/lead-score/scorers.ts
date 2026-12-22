import type { CrmDealStatus, CrmLeadQuality } from '@prisma/client'
import { rateProspect, type ProspectInput } from '@/lib/crm/org-prospect'
import { SIGNAL_MAX } from '@/lib/workforce/college-signals'
import {
  DAY_MS, bandFor, clamp01, deadlineStage, finish, part, relatedness, round1,
  type DealScore, type DealType, type LeadPart,
} from './core'

/**
 * One scorer per deal type, all on 0-100. Employer types reuse rateProspect's parts (org-prospect.ts) and the outplacement lead
 * score; workforce reuses the chamber lead score (chambers/score.ts) and the partner fit scores (geo/partner-scoring.ts) of
 * workforce boards, job centers and economic development orgs; colleges reuse LocalCollege.score. Grants, RFPs and investors use
 * the template scorers below. Pure.
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// ── shared parts: who we can reach there, and where the deal stands ──

export interface ContactFacts {
  /** People in the CRM at the org. */
  named: number
  /** Of those, with an address Hunter called deliverable that is not on the do-not-email list. */
  emailable: number
  /** Warm by the written rule: not Hunter-sourced, and HOT/WARM, a 1st-degree connection or two-way history. */
  warm: number
  decisionMakers: number
  meetings: number
  routesIn: number
}

export const NO_CONTACTS: ContactFacts = { named: 0, emailable: 0, warm: 0, decisionMakers: 0, meetings: 0, routesIn: 0 }

export interface StandingFacts {
  dealStatus: CrmDealStatus | null
  /** The owner's own grade; UNGRADED when the nightly job set it (that grade is not his). */
  ownerGrade: CrmLeadQuality
  meetings: number
}

export const isDead = (s: StandingFacts) => s.dealStatus === 'LOST' || s.ownerGrade === 'D'

export function contactPart(max: number, c: ContactFacts, extraNamed: string | null = null): LeadPart {
  const named = c.named > 0 || !!extraNamed
  const frac = (named ? 0.4 : 0) + (c.emailable > 0 ? 0.3 : 0) + (c.warm > 0 || c.meetings > 0 ? 0.3 : 0)
  const bits: string[] = []
  if (c.named > 0) bits.push(plural(c.named, 'contact'))
  else if (extraNamed) bits.push(`named contact: ${extraNamed}`)
  if (c.emailable > 0) bits.push(`${c.emailable} with a deliverable email`)
  else if (named) bits.push('no deliverable email yet')
  if (c.warm > 0) bits.push(`${c.warm} warm`)
  else if (c.meetings > 0) bits.push(plural(c.meetings, 'meeting') + ' held')
  return part('Contact', max, frac, bits.length ? bits.join(', ') : 'No one named there yet')
}

const DEAL_FRAC: Partial<Record<CrmDealStatus, number>> = { PROSPECT: 0.1, CONTACTED: 0.3, IN_CONVERSATION: 0.6, PROPOSAL: 0.8, PILOT: 0.9, CUSTOMER: 1 }

export function standingPart(max: number, s: StandingFacts): LeadPart {
  let frac = s.dealStatus ? DEAL_FRAC[s.dealStatus] ?? 0 : 0
  const bits: string[] = []
  if (s.dealStatus && (DEAL_FRAC[s.dealStatus] ?? 0) > 0) bits.push(`deal: ${s.dealStatus.toLowerCase().replace(/_/g, ' ')}`)
  if (s.meetings > 0) { frac += 0.3; bits.push(plural(s.meetings, 'meeting')) }
  if (s.ownerGrade === 'A' || s.ownerGrade === 'B') { frac += s.ownerGrade === 'A' ? 0.3 : 0.2; bits.push(`you graded it ${s.ownerGrade}`) }
  if (s.dealStatus === 'LOST') bits.push('marked lost')
  if (s.ownerGrade === 'D') bits.push('you graded it D')
  return part('Standing', max, frac, bits.length ? bits.join(', ') : 'No deal or meeting yet')
}

/** A score stored by another scorer (chamber, partner fit, college), kept as it is with its parts. */
export function fromStored(type: DealType, score: number, parts: LeadPart[], source: string, dead: boolean, why?: string): DealScore {
  const s = round1(Math.max(0, Math.min(100, score)))
  const w = why ?? [...parts].filter((p) => p.points > 0 && p.note).sort((a, b) => b.points / (b.max || 1) - a.points / (a.max || 1)).slice(0, 3).map((p) => p.note).join(' · ')
  return { type, score: s, band: bandFor(s, dead), parts, why: w.slice(0, 500), source }
}

/** Parts as the chamber and partner fit scores store them ({label, points, max, note, known}). */
export function partsFromBreakdown(v: unknown): LeadPart[] {
  const raw = (v && typeof v === 'object' && Array.isArray((v as { parts?: unknown }).parts) ? (v as { parts: unknown[] }).parts : []) as Record<string, unknown>[]
  return raw.filter((p) => p && typeof p.label === 'string').map((p) => ({
    label: String(p.label),
    points: Number(p.points) || 0,
    max: Number(p.max) || 0,
    note: `${p.known === false ? 'Not known: ' : ''}${typeof p.note === 'string' ? p.note.replace(/^Not known: /, '') : ''}`,
  }))
}

// ── employer: hiring and outplacement ──

/** Hiring: open jobs, candidate pull, reach and standing (rateProspect's parts without the layoff trigger). */
export function scoreEmployerHiring(p: ProspectInput): DealScore {
  const r = rateProspect(p)
  const parts = r.components.filter((c) => c.key !== 'trigger').map((c) => ({ label: c.label, points: c.points, max: c.max, note: c.reason ?? `No ${c.label.toLowerCase()} signal` }))
  return finish('EMPLOYER_HIRING', parts, 'employer rating (open jobs, candidates, reach, standing)', { dead: p.dealStatus === 'LOST' || p.leadQuality === 'D' })
}

/** Outplacement: the outplacement lead score when the org has an open outplacement lead; else the layoff trigger, reach and standing. */
export function scoreEmployerOutplacement(p: ProspectInput, lead: { score: number; why: string; title: string } | null): DealScore {
  const dead = p.dealStatus === 'LOST' || p.leadQuality === 'D'
  if (lead) {
    return fromStored('EMPLOYER_OUTPLACEMENT', lead.score, [
      { label: 'Outplacement lead score', points: round1(lead.score), max: 100, note: `${lead.title}: ${lead.why || 'scored'}` },
    ], 'outplacement lead score', dead, lead.why)
  }
  const r = rateProspect(p)
  const parts = r.components.filter((c) => c.key === 'trigger' || c.key === 'reach' || c.key === 'standing')
    .map((c) => ({ label: c.label, points: c.points, max: c.max, note: c.reason ?? (c.key === 'trigger' ? 'No layoff notice in 18 months' : `No ${c.label.toLowerCase()} signal`) }))
  return finish('EMPLOYER_OUTPLACEMENT', parts, 'employer rating (layoff trigger, reach, standing)', { dead })
}

// ── workforce: chambers, economic development, boards, job centers ──

export interface WorkforceInput {
  /** Scores stored by the chamber list and the partner directories, each with its parts. */
  stored: { score: number; parts: LeadPart[]; source: string }[]
  /** The best stored workforce initiative rank (workforce_opportunities pipeline), with its title. */
  initiative: { score: number; title: string } | null
  /** The org's name and focus, for mission fit when nothing is stored. */
  text: string
  contacts: ContactFacts
  standing: StandingFacts
}

export function scoreWorkforce(i: WorkforceInput): DealScore {
  const dead = isDead(i.standing)
  const best = [...i.stored].sort((a, b) => b.score - a.score)[0]
  if (best) {
    const others = i.stored.filter((s) => s !== best).map((s) => `${s.source} ${Math.round(s.score)}`)
    const why = [...best.parts].filter((p) => p.points > 0 && p.note && !p.note.startsWith('Not known')).sort((a, b) => b.points / (b.max || 1) - a.points / (a.max || 1)).slice(0, 3).map((p) => p.note)
    if (others.length) why.push(`also ${others.join(', ')}`)
    return fromStored('WORKFORCE', best.score, best.parts, best.source, dead, why.join(' · '))
  }
  const rel = relatedness(i.text)
  const parts = [
    part('Mission fit', 30, rel.frac, rel.hits.length ? `Works on ${rel.hits.slice(0, 3).join(', ')}` : 'Nothing on file says it works on jobs or layoffs'),
    part('Workforce initiative', 25, i.initiative ? clamp01(i.initiative.score / 100) : null,
      i.initiative ? `${i.initiative.title} (ranked ${Math.round(i.initiative.score)})` : 'No workforce initiative on file'),
    contactPart(25, i.contacts),
    standingPart(20, i.standing),
  ]
  return finish('WORKFORCE', parts, 'template (no chamber or directory score on file)', { dead })
}

// ── college ──

export interface CollegeInput { score: number | null; tier: string | null; parts: unknown; contacts: ContactFacts; standing: StandingFacts }

export function scoreCollege(i: CollegeInput): DealScore {
  const dead = isDead(i.standing)
  if (i.score != null) {
    const p = (i.parts && typeof i.parts === 'object' ? i.parts : {}) as Record<string, unknown>
    const num = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : null)
    const signals = p.signals && typeof p.signals === 'object' ? (p.signals as { total?: number }).total ?? null : null
    const notes = Array.isArray(p.notes) ? (p.notes as unknown[]).filter((n): n is string => typeof n === 'string') : []
    const parts: LeadPart[] = []
    const add = (label: string, v: number | null, max: number) => { if (v != null) parts.push({ label, points: round1(v), max, note: '' }) }
    add('Fit', num('fit'), 30); add('Size', num('size'), 20); add('Interest', num('interest'), 20); add('Profile', num('profile'), 20)
    add('Contact details', num('contacts'), 10); add('Signals', signals, SIGNAL_MAX); add('Relationship', num('relationship'), 40)
    notes.slice(0, parts.length).forEach((n, k) => { parts[k] = { ...parts[k], note: n } })
    if (notes.length > parts.length) parts.push({ label: 'More', points: 0, max: 0, note: notes.slice(parts.length).join(' · ') })
    return fromStored('COLLEGE', i.score, parts, `college rank${i.tier ? ` (tier ${i.tier})` : ''}`, dead, notes.slice(0, 3).join(' · '))
  }
  const parts = [
    part('Fit', 30, null, 'Not ranked on the college list yet'),
    contactPart(40, i.contacts),
    standingPart(30, i.standing),
  ]
  return finish('COLLEGE', parts, 'template (not on the college list)', { dead })
}

// ── grants: funders and programs ──

export interface GrantInput {
  /** Name, focus, thesis and the titles of its grant opportunities. */
  text: string
  /** CrmEligibility of its profile or best opportunity, or a FundingOpportunity eligibility. */
  eligibility: string | null
  /** The largest grant or check on file (USD). */
  amount: number | null
  /** The next open deadline, else the latest one passed (up to a year ago counts). */
  deadline: Date | null
  /** The program the deadline belongs to. */
  subject: string | null
  contacts: ContactFacts
  standing: StandingFacts
  now: Date
}

const ELIGIBLE: Record<string, [number, string]> = {
  FOR_PROFIT_ELIGIBLE: [1, 'Open to a company like us'],
  DIRECT: [1, 'We can apply directly'],
  NOT_APPLICABLE: [0.8, 'No eligibility limit on file'],
  UNKNOWN: [0.5, 'Eligibility not checked yet'],
  PARTNER_OR_RESEARCH: [0.5, 'Only through a partner or research lead'],
  VIA_PARTNER: [0.5, 'Only through a partner'],
  NONPROFIT_ONLY: [0.1, 'Nonprofits only: needs a nonprofit partner'],
}

/** Timing for a grant or RFP: open (by how much time is left) or after the award (closed up to a year ago). */
export function timingPart(max: number, deadline: Date | null, now: Date, kind: 'grant' | 'rfp'): { part: LeadPart; stage: 'open' | 'after_award' | 'expired' } {
  const stage = deadlineStage(deadline, now)
  if (!deadline) return { part: part('Timing', max, kind === 'rfp' ? 0.5 : null, 'No deadline on file (rolling or not known)'), stage: 'open' }
  const days = Math.round((deadline.getTime() - now.getTime()) / DAY_MS)
  if (stage === 'open') {
    const frac = kind === 'rfp' ? (days < 10 ? 0.4 : days <= 60 ? 1 : 0.8) : (days <= 21 ? 0.7 : days <= 120 ? 1 : 0.7)
    return { part: part('Timing', max, frac, `Closes in ${plural(days, 'day')}${days < (kind === 'rfp' ? 10 : 22) ? ': tight' : ''}`), stage }
  }
  if (stage === 'after_award') {
    return {
      part: part('Timing', max, 0.35, `Closed ${plural(-days, 'day')} ago: after the award, sell to the winner as a sub-vendor, or line up the next round`),
      stage,
    }
  }
  return { part: part('Timing', max, 0, `Closed ${plural(-days, 'day')} ago: more than a year, out of the score`), stage }
}

export function scoreGrant(i: GrantInput): DealScore {
  const rel = relatedness(i.text)
  const [ef, en] = i.eligibility && ELIGIBLE[i.eligibility] ? ELIGIBLE[i.eligibility] : [null, 'Eligibility not on file']
  const amt = i.amount && i.amount > 0 ? clamp01((Math.log10(i.amount) - 4) / 2) : null // $10k → 0, $1M → 1
  const timing = timingPart(15, i.deadline, i.now, 'grant')
  const parts = [
    part('Fit to what we do', 25, rel.frac, rel.hits.length ? `Funds ${rel.hits.slice(0, 3).join(', ')}` : rel.frac === null ? 'No focus or program text on file' : 'Nothing on file about jobs, careers or workforce'),
    part('Eligible', 15, ef, en),
    part('Grant size', 15, amt, i.amount ? `Up to $${Math.round(i.amount).toLocaleString('en-US')}` : 'No amount on file'),
    timing.part,
    contactPart(20, i.contacts),
    standingPart(10, i.standing),
  ]
  return finish('GRANT', parts, 'grant template', {
    dead: isDead(i.standing), stage: timing.stage === 'after_award' ? 'after_award' : 'open', subject: i.subject ?? undefined,
  })
}

// ── RFPs and bids ──

export interface RfpInput {
  title: string
  /** BoardBid status OPEN, or an open RFP-like opportunity. */
  listedOpen: boolean
  deadline: Date | null
  /** The named contact on the bid itself, if any. */
  bidContact: string | null
  contacts: ContactFacts
  standing: StandingFacts
  /** Who won it, when an award is on file. */
  winner: string | null
  now: Date
}

export function scoreRfp(i: RfpInput): DealScore {
  const timing = timingPart(15, i.deadline, i.now, 'rfp')
  const after = timing.stage === 'after_award'
  const rel = relatedness(i.title)
  const statusFrac = after ? 0.4 : i.deadline ? 1 : i.listedOpen ? 0.6 : 0.5
  const statusNote = after
    ? (i.winner ? `Awarded to ${i.winner}: offer them the job-seeker or employer side as a sub-vendor` : 'Closed: find the winner for a subcontract, or line up the next cycle with the issuer')
    : i.deadline ? 'Open bid with a deadline' : i.listedOpen ? 'Listed open, no deadline given' : 'Open opportunity'
  const parts = [
    part('Bid status', 25, statusFrac, `${statusNote}: ${i.title}`.slice(0, 240)),
    part('Related to what we do', 20, rel.frac, rel.hits.length ? `About ${rel.hits.slice(0, 3).join(', ')}` : 'Title does not name jobs, careers or workforce'),
    timing.part,
    contactPart(25, i.contacts, i.bidContact),
    standingPart(15, i.standing),
  ]
  return finish('RFP', parts, 'RFP template', { dead: isDead(i.standing), stage: after ? 'after_award' : 'open', subject: i.title })
}

// ── investors ──

export interface InvestmentInput {
  stageFocus: string[]
  checkMin: number | null
  checkMax: number | null
  /** Thesis and focus. */
  thesis: string
  contacts: ContactFacts
  standing: StandingFacts
}

const OUR_THESIS = /\b(future of work|hr ?tech|work ?tech|ed ?tech|education|workforce|labor|talent|careers?|hiring|recruit\w*|artificial intelligence|ai|saas|marketplace|impact|economic mobility|upskill\w*|reskill\w*)\b/gi

export function scoreInvestment(i: InvestmentInput): DealScore {
  const stages = i.stageFocus.map((s) => s.toUpperCase())
  const early = stages.some((s) => /PRE_SEED|SEED/.test(s))
  const stageFrac = !stages.length ? null : early ? 1 : stages.includes('SERIES_A') ? 0.5 : 0.15
  const lo = i.checkMin ?? i.checkMax, hi = i.checkMax ?? i.checkMin
  const checkFrac = lo == null || hi == null ? null : hi >= 25_000 && lo <= 2_000_000 ? 1 : lo > 5_000_000 ? 0.15 : 0.5
  const hits = [...new Set((i.thesis.match(OUR_THESIS) ?? []).map((h) => h.toLowerCase()))]
  const thesisFrac = !i.thesis.trim() ? null : hits.length >= 2 ? 1 : hits.length === 1 ? 0.6 : 0.15
  const c = i.contacts
  const warmFrac = c.warm > 0 ? 1 : c.meetings > 0 ? 0.8 : c.routesIn > 0 ? 0.7 : c.named > 0 ? 0.25 : 0
  const money = (n: number) => (n >= 1e6 ? `$${round1(n / 1e6)}M` : `$${Math.round(n / 1000)}k`)
  const parts = [
    part('Stage fit', 20, stageFrac, stages.length ? `Invests at ${stages.join(', ').toLowerCase().replace(/_/g, '-')}` : 'Stage not on file'),
    part('Check size', 15, checkFrac, lo != null && hi != null ? `Checks ${money(lo)}${hi !== lo ? `-${money(hi)}` : ''}` : 'Check size not on file'),
    part('Thesis fit', 15, thesisFrac, hits.length ? `Thesis names ${hits.slice(0, 3).join(', ')}` : thesisFrac === null ? 'No thesis on file' : 'Thesis does not name work, talent or education'),
    part('Warm path', 20, warmFrac, c.warm > 0 ? `${c.warm} warm contact` : c.meetings > 0 ? 'We have met' : c.routesIn > 0 ? plural(c.routesIn, 'route') + ' in' : c.named > 0 ? 'Contact on file, not warm' : 'No path in yet'),
    part('Contact', 20, (c.named > 0 ? 0.5 : 0) + (c.emailable > 0 ? 0.5 : 0), c.named > 0 ? `${plural(c.named, 'contact')}${c.emailable ? `, ${c.emailable} with a deliverable email` : ', no deliverable email yet'}` : 'No one named there yet'),
    standingPart(10, i.standing),
  ]
  return finish('INVESTMENT', parts, 'investor template', { dead: isDead(i.standing) })
}
