/**
 * Prospect signals for a college and what they are worth in its rank, and the office to start with.
 * The signals are CollegeSignal rows (scripts/colleges/load-prospect-signals.ts): AI grants and partnerships,
 * lifetime alumni career promises and career guarantees, enrollment change, operating deficits, program
 * cuts and leadership changes, every one with its source. Pure functions: the weekly ranking supplies the rows.
 */

import { degreeExposure } from '@/lib/crm/degree-ai-exposure'

export type SignalKind =
  | 'AI_GRANT' | 'AI_PARTNERSHIP' | 'LIFETIME_CAREER' | 'CAREER_GUARANTEE'
  | 'ENROLLMENT_CHANGE' | 'OPERATING_DEFICIT' | 'PROGRAM_CUTS' | 'LEADERSHIP_CHANGE'
  | 'COMPETITOR_CUSTOMER' | 'OES_LEARNING_HOUSE' | 'OPM_PARTNER' | 'INNOVATION_MEMBER' | 'CONFERENCE_PRESENCE'
  | 'ALUMNI_ON_NEXTCHAPTER' | 'ENTREPRENEURSHIP' | 'KNOWN_CONTACT'

export interface CollegeSignalFact {
  kind: string
  sourceKey: string
  label: string
  amount: number | null
  /** ENROLLMENT_CHANGE: fractional change; OPERATING_DEFICIT: deficit / expenses; NSF AI_GRANT: awards for teaching or workforce. */
  value: number | null
  detail?: unknown
}

export const SIGNAL_LABELS: Record<SignalKind, string> = {
  AI_GRANT: 'AI grant',
  AI_PARTNERSHIP: 'AI partnership',
  LIFETIME_CAREER: 'Lifetime alumni career help',
  CAREER_GUARANTEE: 'Career guarantee',
  ENROLLMENT_CHANGE: 'Enrollment change',
  OPERATING_DEFICIT: 'Operating deficit',
  PROGRAM_CUTS: 'Program cuts',
  LEADERSHIP_CHANGE: 'New leadership',
  COMPETITOR_CUSTOMER: 'Buys a similar product',
  OES_LEARNING_HOUSE: 'OES or Learning House partner',
  OPM_PARTNER: 'Worked with an OPM',
  INNOVATION_MEMBER: 'Reinventing higher ed',
  CONFERENCE_PRESENCE: 'Higher-ed conference',
  ALUMNI_ON_NEXTCHAPTER: 'Alumni on NextChapter',
  ENTREPRENEURSHIP: 'Entrepreneurship center',
  KNOWN_CONTACT: 'Someone on our team knows a leader there',
}

export interface SignalParts {
  /** AI money and partnerships, up to 7. */
  ai: number
  /** Stated focus on alumni: lifetime alumni career help, career guarantees, alumni career language on its pages, up to 8. */
  alumni: number
  /** Falling enrollment, deficits, cuts, new leadership, and being a smaller college, up to 7. */
  pressure: number
  /** Already buys or acts like a buyer: similar products, OES or Learning House, an OPM, reinvention commitments,
   * higher-ed conferences, executive education, entrepreneurship, workforce programs, budget. Up to 6. */
  buyer?: number
  /** Layoffs near the college, up to 4. */
  layoffs?: number
  /** Contact details we hold for the college, up to 3. */
  reach?: number
  /** Can decide and move fast: an independent college (private, not part of a state system) and a small one, up to 3. */
  speed?: number
  /** Leans on its donors without mega donors: private gifts as a share of the budget, and a mid-size endowment, up to 3. */
  giving?: number
  /** Alumni in fields most exposed to AI, and a program that could help them (AI degrees, executive or continuing
   * education, retraining, an AI grant or partnership), up to 4. */
  aiRisk?: number
  total: number
}

/** The most signal points a college can have (the parts add up to 46; the total is held to 40). */
export const SIGNAL_MAX = 40

export interface SignalContext {
  interestSignals: string[]
  size: number | null
  /** IPEDS sector: 1/4 public, 2/5 private nonprofit, 3/6 for-profit. */
  sector?: number | null
  /** IPEDS facts for giving: students enrolled, endowment and private gifts (dollars). */
  enrollment?: number | null
  endowment?: number | null
  privateGifts?: number | null
  /** The college's five largest fields of study (College Scorecard), for how exposed its graduates are to AI. */
  topMajors?: { field: string; share: number }[] | null
  aiDegrees?: boolean
  hasExecEd?: boolean | null
  hasRetraining?: boolean | null
  /** IPEDS total expenses, dollars: the size of the budget. */
  budget?: number | null
  /** Jobs in layoff filings in the college's workforce areas in the last year. */
  areaJobsLost?: number
  communityCollege?: boolean
  /** The best contact we hold at its career, alumni, development or executive-education office. */
  contactQuality?: 'personal' | 'named' | 'line' | null
  /** Someone at the college in the CRM. */
  someoneInCrm?: boolean
}

const isLilly = (s: CollegeSignalFact) => /lilly/i.test(s.sourceKey)
const nsfDetail = (s: CollegeSignalFact) => (s.detail ?? {}) as { awards?: number; eduAwards?: number; top?: { title: string; pi: string | null; edu?: boolean }[] }

/**
 * Up to 30 points from the signals (SIGNAL_MAX), and a note for each that counted.
 * AI (7): a Lilly Endowment AI grant 7 (money the provost must spend on AI, 2027-2029); another listed AI grant
 * (Gates, ED FIPSE, a researched one) 5; an NSF AI award for teaching or the workforce 5, research AI awards 2
 * (3 for five or more), since nearly every research university has those; a corporate AI-education partnership 3;
 * AI degrees on IPEDS completions 1.
 * Alumni (6): a lifetime career promise 5, a career guarantee 2, alumni career language on its own pages 3
 * (when no lifetime promise is known), lifelong-learning language 1.
 * Pressure (7): undergraduate enrollment down 20%+ 4, 10%+ 3, 5%+ 2, any 1; expenses above revenue 2; program
 * cuts 2; new leadership 1; 1,000-9,999 students 1 (the colleges that feel the value question and can still decide).
 * Buyer (6; owner, 2026-12-20): a named customer of a product sold to career or alumni offices 2 (3 for two or more
 * products); a reinvention commitment (University Innovation Alliance, C-BEN, lifelong-learning pledges) 2; an OES or
 * Learning House partner 1.5 ("slight"); another OPM partner 0.5 ("only very slight"); a higher-ed conference
 * presenter 1; an entrepreneurship center 1; executive education 1; workforce programs (retraining, or a community
 * college) 1; a budget (IPEDS expenses) of $250M+ 1, $50M+ 0.5.
 * Layoffs (4): 10,000+ jobs in layoff filings nearby in a year 3, 2,500+ 2, 500+ 1.
 * Candidates (owner, 2026-12-20): a bonus point when real candidates registered on NextChapter list the college.
 * Reach (3; owner, 2026-12-20, "if we have contact info, better lead"): a named office leader with their own email 2,
 * a named leader 1, the office's general line 0.5; someone at the college in the CRM 1.
 */
export function signalsPart(signals: CollegeSignalFact[], ctx: SignalContext, notes: string[]): SignalParts {
  const of = (k: SignalKind) => signals.filter((s) => s.kind === k)
  const grants = of('AI_GRANT')
  const nsf = grants.find((s) => s.sourceKey === 'nsf')
  const listed = grants.filter((s) => s.sourceKey !== 'nsf')
  const partnerships = of('AI_PARTNERSHIP')

  let ai = 0
  if (listed.some(isLilly)) { ai = 7; notes.push('Lilly Endowment AI grant') }
  else if (listed.length) { ai = 5; notes.push(listed[0].label) }
  if (nsf) {
    const d = nsfDetail(nsf)
    const edu = d.eduAwards ?? nsf.value ?? 0
    ai = Math.max(ai, edu > 0 ? 5 : (d.awards ?? 1) >= 5 ? 3 : 2)
    notes.push(nsf.label)
  }
  if (partnerships.length) { ai = Math.max(ai, 3) + (ai >= 3 ? 1 : 0); notes.push(partnerships.map((p) => p.label).join('; ')) }
  if (ctx.aiDegrees) ai += 1
  ai = Math.min(7, ai)

  let alumni = 0
  const lifetime = of('LIFETIME_CAREER')
  // A stated focus on alumni is the key differentiator (owner, 2026-12-20), so it is worth up to 8, more than any part but AI.
  if (lifetime.length) { alumni = 6; notes.push(lifetime[0].label) }
  else if (ctx.interestSignals.includes('lifetimeCareer')) { alumni = 6; notes.push('Its pages promise alumni career help for life') }
  else if (ctx.interestSignals.includes('alumniCareers')) { alumni = 4; notes.push('Its pages offer career help to alumni') }
  const guarantee = of('CAREER_GUARANTEE')
  if (guarantee.length) { alumni += 2; notes.push(guarantee[0].label) }
  if (ctx.interestSignals.includes('lifelong')) alumni += 1
  alumni = Math.min(8, alumni)

  let pressure = 0
  const enroll = of('ENROLLMENT_CHANGE')[0]
  if (enroll?.value != null && enroll.value < 0) {
    pressure += enroll.value <= -0.2 ? 4 : enroll.value <= -0.1 ? 3 : enroll.value <= -0.05 ? 2 : 1
    if (enroll.value <= -0.05) notes.push(enroll.label)
  }
  const deficit = of('OPERATING_DEFICIT')[0]
  if (deficit) { pressure += 2; notes.push(deficit.label) }
  const cuts = of('PROGRAM_CUTS')
  if (cuts.length) { pressure += 2; notes.push(cuts[0].label) }
  const leaders = of('LEADERSHIP_CHANGE')
  if (leaders.length) { pressure += 1; notes.push(leaders[0].label) }
  if (ctx.size === 2 || ctx.size === 3) pressure += 1
  pressure = Math.min(7, pressure)

  const lists = (k: SignalKind) => [...new Set(of(k).map((x) => (x.detail as { vendor?: string } | null)?.vendor ?? x.sourceKey.split(':').slice(2).join(':') ?? x.label))]
  let buyer = 0
  const products = lists('COMPETITOR_CUSTOMER')
  if (products.length) { buyer += products.length >= 2 ? 3 : 2; notes.push(`Buys ${products.join(', ')}`) }
  const reinvent = of('INNOVATION_MEMBER')
  if (reinvent.length) { buyer += 2; notes.push(reinvent.map((x) => x.label).join('; ')) }
  const oes = lists('OES_LEARNING_HOUSE')
  if (oes.length) { buyer += 1.5; notes.push(`${oes.join(' and ')} partner`) }
  const opm = lists('OPM_PARTNER')
  if (opm.length) { buyer += 0.5; notes.push(`Worked with an OPM (${opm.join(', ')})`) }
  const confs = of('CONFERENCE_PRESENCE')
  if (confs.length) { buyer += 1; notes.push(confs.map((x) => x.label).slice(0, 3).join('; ')) }
  if (of('ENTREPRENEURSHIP').length) { buyer += 1; notes.push('Entrepreneurship program or center') }
  if (ctx.hasExecEd) buyer += 1
  if (ctx.hasRetraining || ctx.communityCollege) buyer += 1
  if (ctx.budget != null && ctx.budget >= 250e6) buyer += 1
  else if (ctx.budget != null && ctx.budget >= 50e6) buyer += 0.5
  buyer = Math.min(6, buyer)

  let layoffs = 0
  const lost = ctx.areaJobsLost ?? 0
  layoffs += lost >= 10_000 ? 3 : lost >= 2_500 ? 2 : lost >= 500 ? 1 : 0
  layoffs = Math.min(4, layoffs)
  // A bonus point when real candidates (not test or sample accounts) registered on NextChapter list the college.
  const known = of('KNOWN_CONTACT')[0]
  if (known) notes.push(known.label)
  const ours = of('ALUMNI_ON_NEXTCHAPTER')[0]
  const candidates = ours ? 1 : 0
  if (ours) notes.push(ours.label)

  let reach = ctx.contactQuality === 'personal' ? 2 : ctx.contactQuality === 'named' ? 1 : ctx.contactQuality === 'line' ? 0.5 : 0
  if (ctx.someoneInCrm) reach += 1
  reach = Math.min(3, reach)

  // Can move fast (owner, 2026-12-20: "bonus for colleges that are less bureaucratic and can move faster"). An independent
  // college answers to its own president and board, not a state system or legislature; a small one has fewer layers
  // between the person we meet and a yes. Public colleges and large universities score 0.
  const sector = ctx.sector ?? null
  let speed = sector === 2 || sector === 5 ? 1.5 : sector === 3 || sector === 6 ? 1 : 0
  speed += ctx.size === 1 || ctx.size === 2 ? 1.5 : ctx.size === 3 ? 0.5 : 0
  speed = Math.min(3, speed)
  if (speed >= 2.5) notes.push('Independent and small: can decide fast')

  // Cares about alumni giving, without mega donors (owner, 2026-12-20): a college whose budget leans on private gifts
  // has to keep its alumni close. Gifts of $100M+ a year or an endowment of $500k+ per student are mega donors: 0.
  let giving = 0
  const perStudent = ctx.endowment != null && ctx.enrollment ? ctx.endowment / ctx.enrollment : null
  const mega = (ctx.privateGifts ?? 0) >= 100e6 || (perStudent ?? 0) >= 500e3
  if (!mega) {
    const giftShare = ctx.privateGifts != null && ctx.budget ? ctx.privateGifts / ctx.budget : null
    if (giftShare != null) {
      giving += giftShare >= 0.12 ? 2 : giftShare >= 0.06 ? 1.5 : giftShare >= 0.03 ? 1 : 0
      if (giftShare >= 0.06) notes.push(`Private gifts are ${Math.round(giftShare * 100)}% of its budget`)
    }
    if (perStudent != null && perStudent >= 25e3) giving += 1
  }
  giving = Math.min(3, giving)

  // Alumni most at risk from AI, and a program that could help them (owner, 2026-12-20). Risk is the share of its
  // graduates in fields whose occupations are highly exposed to AI (business, computing, engineering, science, law,
  // media); the help counts only where that risk is there.
  let aiRisk = 0
  const exposure = ctx.topMajors?.length ? degreeExposure(ctx.topMajors) : null
  const high = exposure?.highShare ?? 0
  const risk = high >= 0.4 ? 2 : high >= 0.25 ? 1.5 : high >= 0.15 ? 1 : 0
  if (risk) {
    const help = ctx.aiDegrees || ctx.hasExecEd || ctx.hasRetraining || grants.length > 0 || partnerships.length > 0
    aiRisk = risk + (help ? 2 : 0)
    notes.push(`${Math.round(high * 100)}% of graduates in fields highly exposed to AI${help ? ', and it has a program that could help' : ''}`)
  }
  aiRisk = Math.min(4, aiRisk)

  const total = Math.min(SIGNAL_MAX, ai + alumni + pressure + buyer + layoffs + reach + speed + giving + aiRisk + candidates)
  return { ai, alumni, pressure, buyer, layoffs, reach, speed, giving, aiRisk, total: Math.round(total * 10) / 10 }
}

export interface FirstOffice {
  office: string
  why: string
  /** A named person to ask for, from the college's own pages or an AI grant. */
  person?: string | null
}

/**
 * Where to start at this college. Small colleges decide at the top; regional publics through academic affairs
 * and their continuing-education or online unit; large research universities are decentralized, so start with
 * the unit that already sells to working adults. A Lilly or other AI grant makes its lead the sponsor.
 */
export function firstOffice(c: {
  sector: number | null
  carnegie: number | null
  size: number | null
  signals: CollegeSignalFact[]
  contacts: { role: string; name: string | null; title: string | null }[]
  hasExecEd?: boolean | null
  communityCollege?: boolean
}): FirstOffice {
  const named = (role: string) => c.contacts.find((x) => x.role === role && x.name)
  const who = (role: string) => { const p = named(role); return p ? `${p.name}${p.title ? `, ${p.title}` : ''}` : null }
  const grants = c.signals.filter((s) => s.kind === 'AI_GRANT')
  const lilly = grants.find(isLilly)
  const eduAward = grants.map((s) => nsfDetail(s).top?.find((a) => a.edu && a.pi)).find(Boolean)
  const research = c.carnegie === 15 || c.size === 5
  const small = c.size != null && c.size <= 2
  const privateNonprofit = c.sector === 2

  if (lilly) return { office: 'Provost (owner of the Lilly AI grant)', why: 'The Lilly AI money runs 2027-2029 and must be spent on AI across the college; career outcomes in an AI economy fit it.', person: who('career') }
  if (c.communityCollege) return { office: 'Workforce development and continuing education (dean or vice president)', why: 'Community colleges serve laid-off adults through workforce and continuing education, and work with the local workforce board.', person: who('career') ?? who('execEd') }
  if (research) {
    const unit = c.hasExecEd ? 'Continuing, professional or executive education' : 'Continuing education or online learning'
    return { office: `${unit}, then the alumni association`, why: 'Large universities buy unit by unit; the unit that already sells to working adults owns alumni coming back to learn.', person: who('execEd') ?? who('alumni') }
  }
  if (small && privateNonprofit) return { office: 'President or provost, with the career center director', why: 'Small private colleges decide at the top, and lifetime career help is an admissions and retention argument.', person: who('career') }
  if (c.sector === 1) return { office: 'Provost (academic affairs), with continuing education or online', why: 'Regional publics fund this through academic affairs and their adult and online programs.', person: eduAward?.pi ?? who('career') }
  return { office: 'Career center director, with alumni relations', why: 'The career office already serves alumni and needs a way to do it at scale.', person: who('career') ?? who('alumni') }
}
