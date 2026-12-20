/**
 * Prospect signals for a college and what they are worth in its rank, and the office to start with.
 * The signals are CollegeSignal rows (scripts/colleges/load-prospect-signals.ts): AI grants and partnerships,
 * lifetime alumni career promises and career guarantees, enrollment change, operating deficits, program
 * cuts and leadership changes, every one with its source. Pure functions: the weekly ranking supplies the rows.
 */

export type SignalKind =
  | 'AI_GRANT' | 'AI_PARTNERSHIP' | 'LIFETIME_CAREER' | 'CAREER_GUARANTEE'
  | 'ENROLLMENT_CHANGE' | 'OPERATING_DEFICIT' | 'PROGRAM_CUTS' | 'LEADERSHIP_CHANGE'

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
}

export interface SignalParts {
  /** AI money and partnerships, up to 7. */
  ai: number
  /** Lifetime alumni career help, career guarantees, alumni career language on its pages, up to 6. */
  alumni: number
  /** Falling enrollment, deficits, cuts, new leadership, and being a smaller college, up to 7. */
  pressure: number
  total: number
}

const isLilly = (s: CollegeSignalFact) => /lilly/i.test(s.sourceKey)
const nsfDetail = (s: CollegeSignalFact) => (s.detail ?? {}) as { awards?: number; eduAwards?: number; top?: { title: string; pi: string | null; edu?: boolean }[] }

/**
 * Up to 20 points from the signals, and a note for each that counted.
 * AI (7): a Lilly Endowment AI grant 7 (money the provost must spend on AI, 2027-2029); another listed AI grant
 * (Gates, ED FIPSE, a researched one) 5; an NSF AI award for teaching or the workforce 5, research AI awards 2
 * (3 for five or more), since nearly every research university has those; a corporate AI-education partnership 3;
 * AI degrees on IPEDS completions 1.
 * Alumni (6): a lifetime career promise 5, a career guarantee 2, alumni career language on its own pages 3
 * (when no lifetime promise is known), lifelong-learning language 1.
 * Pressure (7): undergraduate enrollment down 20%+ 4, 10%+ 3, 5%+ 2, any 1; expenses above revenue 2; program
 * cuts 2; new leadership 1; 1,000-9,999 students 1 (the colleges that feel the value question and can still decide).
 */
export function signalsPart(
  signals: CollegeSignalFact[],
  ctx: { interestSignals: string[]; size: number | null; aiDegrees?: boolean },
  notes: string[],
): SignalParts {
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
  if (lifetime.length) { alumni = 5; notes.push(lifetime[0].label) }
  else if (ctx.interestSignals.includes('lifetimeCareer')) { alumni = 5; notes.push('Its pages promise alumni career help for life') }
  else if (ctx.interestSignals.includes('alumniCareers')) alumni = 3
  const guarantee = of('CAREER_GUARANTEE')
  if (guarantee.length) { alumni += 2; notes.push(guarantee[0].label) }
  if (ctx.interestSignals.includes('lifelong')) alumni += 1
  alumni = Math.min(6, alumni)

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

  return { ai, alumni, pressure, total: ai + alumni + pressure }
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
  if (research) {
    const unit = c.hasExecEd ? 'Continuing, professional or executive education' : 'Continuing education or online learning'
    return { office: `${unit}, then the alumni association`, why: 'Large universities buy unit by unit; the unit that already sells to working adults owns alumni coming back to learn.', person: who('execEd') ?? who('alumni') }
  }
  if (small && privateNonprofit) return { office: 'President or provost, with the career center director', why: 'Small private colleges decide at the top, and lifetime career help is an admissions and retention argument.', person: who('career') }
  if (c.sector === 1) return { office: 'Provost (academic affairs), with continuing education or online', why: 'Regional publics fund this through academic affairs and their adult and online programs.', person: eduAward?.pi ?? who('career') }
  return { office: 'Career center director, with alumni relations', why: 'The career office already serves alumni and needs a way to do it at scale.', person: who('career') ?? who('alumni') }
}
