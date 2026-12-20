import { titleLeadsRole } from './college-contacts'
import { firstOffice, signalsPart, SIGNAL_MAX, type CollegeSignalFact, type FirstOffice, type SignalParts } from './college-signals'

/**
 * Ranking colleges as pilot partners for mid-career alumni hit by layoffs
 * and AI: who to reach (contacts), whether their alumni are the people this
 * is for (fit), whether there are enough of them without the college being
 * one that runs everything itself (size), and whether the college is
 * already talking about it (interest). Every part is shown, so a rank can
 * always be explained.
 */

/** Themes a college raises on its own office pages — listed phrases, not inference. */
export const INTEREST_THEMES = {
  ai: { label: 'AI', re: /\b(artificial intelligence|generative ai|\bAI\b (skills|literacy|tools|certificate|bootcamp|course|program|workforce|ready|readiness|in the workplace)|machine learning|ChatGPT)\b/i },
  reskilling: { label: 'Reskilling', re: /\b(reskill(ing)?|upskill(ing)?|retrain(ing)?|career (change|changers?|pivot|transition)|mid-?career|returning adults?|adult learners?|career switchers?)\b/i },
  alumniCareers: { label: 'Alumni career help', re: /\b(alumni (career|job|professional) (services|support|coaching|resources|network|advising)|career (services|coaching|support|advising|resources) (for|to) (alumni|graduates)|lifetime career|alumni (can|may) (use|access|schedule|meet))\b/i },
  lifelong: { label: 'Lifelong learning', re: /\b(lifelong learning|micro-?credentials?|professional certificates?|continuing education|non-?credit|stackable credentials?|workforce (training|education|development))\b/i },
  lifetimeCareer: { label: 'Lifetime alumni career help', re: /\b(lifetime (career|access to career)|career (services|support|coaching|help) (for|are free for) life|(for|throughout your) (life|lifetime)[^.]{0,40}career|no matter when (you|they) graduated|(graduated|graduate) [^.]{0,30}50 years ago)\b/i },
  execEd: { label: 'Executive education', re: /\b(executive education|executive (certificate|program|leadership program)s?|custom(ized)? corporate (training|programs?)|corporate (training|education|partnerships?))\b/i },
} as const
export type InterestTheme = keyof typeof INTEREST_THEMES

export function interestSignals(texts: string[]): InterestTheme[] {
  const all = texts.join('\n')
  return (Object.keys(INTEREST_THEMES) as InterestTheme[]).filter((t) => INTEREST_THEMES[t].re.test(all))
}

/** Associate's colleges and two-year special focus — community colleges, whatever their sector says. */
export function isCommunityCollege(c: { carnegie: number | null; sector: number | null }): boolean {
  if (c.carnegie != null) return c.carnegie <= 14
  return c.sector != null && c.sector >= 4
}

/** Generic inboxes and office aliases — not a person you can write to. */
const GENERIC_LOCAL = /^(info|office|contact|hello|team|staff|admin|help|support|career|careers|careercenter|careerservices|career\.services|ccd|alumni|alumniassoc|alumnirelations|giving|give|gift|gifts|donate|foundation|advancement|development|devoffice|ce|conted|continuinged|continuing|pace|execed|exec\.ed|workforce|training|admissions|registrar|events?|news|web|marketing|vp|president|advancementvp|[a-z]+vp|[a-z]*office|[a-z]*center)$/i

/**
 * A person's own address: not an office alias, and built from their name
 * (first or last name, or an initial and the last name).
 */
export function isPersonalEmail(email: string | null, name: string | null): boolean {
  if (!email || !name) return false
  const local = email.split('@')[0].toLowerCase()
  if (GENERIC_LOCAL.test(local)) return false
  const parts = name
    // Credentials and class years after a comma, honorifics before the name.
    .split(',')[0]
    .replace(/\b(dr|mr|mrs|ms|mx|prof|rev|jr|sr|ii|iii)\b\.?/gi, ' ')
    .replace(/\b[A-Z]?'\d{2}\b/g, ' ')
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .split(/[^a-z]+/).filter((p) => p.length >= 2)
  if (!parts.length) return false
  const first = parts[0]
  const last = parts[parts.length - 1]
  const flat = local.replace(/[^a-z]/g, '')
  // Initials and a number ("dc114") is a personal account too.
  const initials = new RegExp(`^${first[0]}[a-z]?${last[0]}\\d+$`)
  return flat.includes(last) || (first.length >= 3 && flat.includes(first)) || flat.startsWith(first[0] + last.slice(0, 4)) || initials.test(local)
}

export interface ScoreInput {
  sector: number | null
  carnegie: number | null
  size: number | null
  admitRate: number | null
  interestSignals: string[]
  contacts: { role: string; name: string | null; title: string | null; email: string | null }[]
  /** WARN-filed jobs lost in the last year across the boards that serve the college's county. */
  areaJobsLost: number
  /** The highest priority of anyone in the CRM at the college. */
  relationship?: 'P0' | 'P1' | 'P2' | null
  /** The college's deal status in the CRM. */
  dealStatus?: string | null
  /**
   * The strongest contact we have at the college, whatever their priority or
   * role: 'hot' (HOT warmth), 'warm' (WARM warmth or a first-degree connection),
   * 'any' (someone in the CRM works there).
   */
  contactStrength?: ContactStrength | null
  /** Someone on our team knows a leader there personally: a direct relationship, worth as much as a P1 contact. */
  knownContact?: boolean
  /**
   * Facts from CollegeProfile (alumni, budget, outcomes, programs). When given,
   * they fill the last 20 of the 100. Left out, the other four parts (80) are
   * scaled to 100, so tier cut-offs keep their meaning.
   */
  profile?: CollegeFacts | null
  /**
   * Sourced prospect signals (CollegeSignal). When given, they fill SIGNAL_WEIGHT of the 100 and the other parts
   * are scaled to fit; left out, the score is as before.
   */
  signals?: CollegeSignalFact[] | null
  /** The college awards AI or data-science degrees (IPEDS completions). */
  aiDegrees?: boolean
}

export type { ContactStrength } from '@/lib/crm/contact-strength'
import type { ContactStrength } from '@/lib/crm/contact-strength'
/** Points of the 100 that the prospect signals fill when they are loaded (their own scale is 0-SIGNAL_MAX).
 * 35 of 20 signal points on 2026-12-19; 45 of 30 from 2026-12-20, when buyer, layoff and reach signals were added. */
export const SIGNAL_WEIGHT = 55

/** What a contact is worth, outside the 100: a warm one helps a lot, any one helps a little. */
/** Warm relationships count a lot; anyone else in the CRM, a LinkedIn connection included, barely. */
export const CONTACT_POINTS: Record<ContactStrength, number> = { hot: 25, warm: 20, any: 3 }

export interface CollegeFacts {
  /** Reported alumni, else the estimate from annual degrees. */
  alumni: number | null
  /** Students enrolled (IPEDS), to judge money per student. */
  enrollment?: number | null
  /** The five largest fields of study (College Scorecard), for the alumni AI-risk signal. */
  topMajors?: { field: string; share: number }[] | null
  expenses: number | null
  endowment: number | null
  privateGifts: number | null
  earnings10: number | null
  employedShare10: number | null
  hasExecEd: boolean | null
  hasRetraining: boolean | null
}

export interface ScoreParts {
  contacts: number
  fit: number
  size: number
  interest: number
  /** Alumni base, budget and giving, graduate outcomes, programs: up to 20 (0 when no facts). */
  profile?: number
  /** AI money, lifetime alumni commitments and pressure on the college: up to 20 (absent when no signals were loaded). */
  signals?: SignalParts
  /** The office to start with, and why. */
  startWith?: FirstOffice
  /** Added for an existing relationship or deal, outside the 100. */
  relationship: number
  notes: string[]
}

/** Carnegie class → how likely the alumni are white-collar, mid-career professionals. */
function programFit(carnegie: number | null, sector: number | null): number {
  if (carnegie == null) return sector === 1 || sector === 2 ? 12 : sector === 4 || sector === 5 ? 8 : 0
  if (carnegie >= 15 && carnegie <= 20) return 20 // doctoral and master's universities
  if (carnegie === 29) return 18 // business and management schools
  if (carnegie === 21 || carnegie === 22 || carnegie === 27 || carnegie === 28) return 14 // baccalaureate, engineering and technology
  if (carnegie === 23) return 6 // mixed baccalaureate/associate's
  if (carnegie <= 14) return 8 // community colleges: workforce and adult programs, though fewer white-collar alumni (ranked since 2026-12-20)
  return 5 // faith, medical, arts, law and other special focus
}


const logFrac = (v: number | null | undefined, lo: number, hi: number): number | null =>
  v == null || !(v > 0) ? null : Math.min(1, Math.max(0, (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))))

/**
 * The college's own facts, up to 20: alumni base 8 (more graduates is a bigger
 * pool of people who will need this), money to act with 6 (budget, endowment,
 * private gifts), weak graduate outcomes 2 (an opening for career help), an
 * executive-education arm 3 and a retraining arm 1 (already sells to working
 * adults). Retraining is worth less because researched colleges answered yes
 * about 90% of the time, so it barely separates them; the executive-education
 * flag also counts executive-format degrees such as an Executive MBA. A fact we do not have scores a neutral 40% of its share and
 * is listed in the notes, so an unresearched college never beats a researched
 * one on ignorance alone.
 */
export function profilePart(f: CollegeFacts, notes: string[]): number {
  const N = 0.4
  const alumni = logFrac(f.alumni, 2_000, 300_000)
  // Money to act with is judged per student when enrollment is known (owner, 2026-12-20: a small college with a large
  // endowment is rich, not poor): budget per student $8k-$150k, endowment per student $2k-$300k (more is no better: the
  // owner wants colleges without mega donors), gifts per student
  // $200-$50k. Without enrollment, the totals as before.
  const enrolled = f.enrollment != null && f.enrollment > 0 ? f.enrollment : null
  const per = (v: number | null) => (v != null && enrolled ? v / enrolled : null)
  const money = (() => {
    const e = enrolled ? logFrac(per(f.expenses), 8e3, 150e3) : logFrac(f.expenses, 10e6, 3e9)
    const en = enrolled ? logFrac(per(f.endowment), 2e3, 300e3) : logFrac(f.endowment, 1e6, 10e9)
    const g = enrolled ? logFrac(per(f.privateGifts), 200, 50e3) : logFrac(f.privateGifts, 1e6, 1e9)
    if (e === null && en === null && g === null) return null
    return enrolled ? 0.35 * (e ?? 0.3) + 0.45 * (en ?? 0.2) + 0.2 * (g ?? 0.2) : 0.6 * (e ?? 0.3) + 0.25 * (en ?? 0.2) + 0.15 * (g ?? 0.2)
  })()
  const endowPer = per(f.endowment)
  if (endowPer != null && endowPer >= 100e3) notes.push(`Endowment of about $${Math.round(endowPer / 1000).toLocaleString()}k per student`)
  const gap = f.employedShare10 == null ? null : 1 - Math.min(1, Math.max(0, (f.employedShare10 - 0.6) / 0.3))
  const flag = (v: boolean | null) => (v == null ? N : v ? 1 : 0)
  if (f.alumni) notes.push(`${f.alumni.toLocaleString()} alumni (estimated unless reported)`)
  if (f.hasExecEd) notes.push('Has an executive-education program')
  if (f.hasRetraining) notes.push('Runs retraining programs')
  if (f.employedShare10 != null && gap !== null && gap > 0.6) notes.push(`Only ${Math.round(f.employedShare10 * 100)}% of entrants working at 10 years`)
  // Money weighs 10 of the 20 since 2026-12-20 (owner: "having money is a big benefit"); it was 6, with alumni 8, gap 2, exec ed 3.
  return Math.round((6 * (alumni ?? N) + 10 * (money ?? N) + 1 * (gap ?? N) + 2 * flag(f.hasExecEd) + 1 * flag(f.hasRetraining)) * 10) / 10
}

export function scoreCollege(c: ScoreInput): { score: number; parts: ScoreParts; tier: 'A' | 'B' | 'C' } {
  const notes: string[] = []

  // Contact details, up to 10 ("any contact helps a little"; a warm contact in
  // the CRM is worth 20-25 on its own, below): per office, a named leader with
  // their own email 2.5, a named leader 1.5, the office's general line 0.5.
  let contacts = 0
  let bestContact = 0
  for (const role of ['career', 'alumni', 'development', 'execEd']) {
    const c0 = c.contacts.filter((x) => x.role === role)
    const best = Math.max(0, ...c0.map((x) => (x.name ? (isPersonalEmail(x.email, x.name) && titleLeadsRole(x.title, role) ? 2.5 : 1.5) : 0.5)))
    contacts += best
    bestContact = Math.max(bestContact, best)
  }
  const contactQuality = bestContact >= 2.5 ? 'personal' as const : bestContact >= 1.5 ? 'named' as const : bestContact > 0 ? 'line' as const : null

  // Fit, up to 30: the kind of college (20) and layoffs around it (10).
  let fit = programFit(c.carnegie, c.sector)
  const area = c.areaJobsLost > 0 ? Math.min(10, Math.round(Math.log10(c.areaJobsLost) * 3 * 10) / 10) : 0
  fit += area
  if (isCommunityCollege(c)) notes.push('Community college')
  if (c.areaJobsLost > 0) notes.push(`${c.areaJobsLost.toLocaleString()} jobs in layoff filings nearby in the last year`)

  // Size, up to 20: 5,000–20,000 students is the sweet spot; very selective
  // schools lose most of it — they run their own alumni career programs.
  // Since 2026-12-20 a college of 1,000-4,999 is worth nearly as much (owner: smaller colleges are wanted, not marked down).
  const bySize: Record<number, number> = { 1: 8, 2: 16, 3: 18, 4: 20, 5: 15 }
  let size = c.size ? bySize[c.size] ?? 0 : 0
  if (c.admitRate != null && c.admitRate < 0.15) { size = Math.max(0, size - 15); notes.push(`Very selective (${Math.round(c.admitRate * 100)}% admitted)`) }
  else if (c.admitRate != null && c.admitRate < 0.3) { size = Math.max(0, size - 8); notes.push(`Selective (${Math.round(c.admitRate * 100)}% admitted)`) }

  // Interest, up to 20: what its own pages talk about.
  const weights: Record<string, number> = { ai: 6, reskilling: 5, alumniCareers: 5, lifetimeCareer: 2, lifelong: 2, execEd: 2 }
  const interest = Math.min(20, c.interestSignals.reduce((s, t) => s + (weights[t] ?? 0), 0))

  // Relationship: someone you have already prioritized there, or a live
  // deal, outranks anything the public data says. P0 and P1 contacts and
  // live deals put the college in tier A; a P2 contact or first contact, in B
  // at least — community colleges included, since you chose them.
  // P2 counts for nothing here (2026-12-20): sync jobs set it in bulk (3,430 college people, 2,600 on one day), so on
  // 1,785 colleges it was a tag, not a relationship, and it sorted them above every college with none.
  const byPriority: Record<string, number> = { P0: 40, P1: 30 }
  const byDeal: Record<string, number> = { CUSTOMER: 40, PILOT: 40, PROPOSAL: 30, IN_CONVERSATION: 30, CONTACTED: 15, PROSPECT: 5 }
  const byContact = c.contactStrength ? CONTACT_POINTS[c.contactStrength] : 0
  // A direct relationship (someone on our team knows a leader there) counts like a P1 (owner, 2026-12-20).
  const relationship = Math.max(c.relationship ? byPriority[c.relationship] ?? 0 : 0, c.dealStatus ? byDeal[c.dealStatus] ?? 0 : 0, byContact, c.knownContact ? 30 : 0)
  if (c.contactStrength === 'hot' || c.contactStrength === 'warm') notes.push('Warm contact in the CRM')
  else if (c.contactStrength === 'any') notes.push('A contact in the CRM')
  if (c.relationship) notes.push(`${c.relationship} contact in the CRM`)
  if (c.knownContact) notes.push('Someone on our team knows a leader there')
  if (c.dealStatus) notes.push(`Deal: ${c.dealStatus.toLowerCase().replace(/_/g, ' ')}`)

  // Contacts 10 + fit 30 + size 20 + interest 20 = 80; the profile part is the
  // other 20. With no facts for the college, scale the 80 to the same 100.
  const profile = c.profile ? profilePart(c.profile, notes) : 0
  const body = contacts + fit + size + interest
  const body100 = c.profile ? body + profile : (body * 100) / 80
  // Signals (the owner's prospect criteria, 2026-12-19: AI grants, alumni investment and 4→40 commitments, pressure
  // on value, cost and enrollment) fill SIGNAL_WEIGHT of the 100 when loaded; the rest is scaled to fit.
  const community = isCommunityCollege(c)
  const signals = c.signals ? signalsPart(c.signals, {
    interestSignals: c.interestSignals, size: c.size, sector: c.sector, aiDegrees: c.aiDegrees, hasExecEd: c.profile?.hasExecEd ?? null, hasRetraining: c.profile?.hasRetraining ?? null,
    budget: c.profile?.expenses ?? null, enrollment: c.profile?.enrollment ?? null, endowment: c.profile?.endowment ?? null,
    privateGifts: c.profile?.privateGifts ?? null, topMajors: c.profile?.topMajors ?? null, areaJobsLost: c.areaJobsLost, communityCollege: community, contactQuality, someoneInCrm: !!c.contactStrength || !!c.relationship,
  }, notes) : undefined
  const score = Math.round(((signals ? body100 * (1 - SIGNAL_WEIGHT / 100) + (signals.total * SIGNAL_WEIGHT) / SIGNAL_MAX : body100) + relationship) * 10) / 10
  const startWith = c.signals ? firstOffice({ sector: c.sector, carnegie: c.carnegie, size: c.size, signals: c.signals, contacts: c.contacts, hasExecEd: c.profile?.hasExecEd ?? null, communityCollege: community }) : undefined
  // Cut-offs sit at 66 and 52 (they were 60 and 45 before the facts part was added
  // and the contact details part cut from 30 to 10, which moved the scale up by
  // about 7 points); on today's data that keeps the same number of A and B colleges.
  // With signals loaded the cut-offs are 58 and 45 (70 and 55 until 2026-12-20, when bulk P2 tags and our own sends
  // stopped counting as relationships and ~1,900 colleges lost 15-20 points they had not earned): tier A is then about the
  // top 200 colleges, B the next 600 or so.
  const [aCut, bCut] = signals ? [58, 45] : [66, 52]
  // With signals loaded, community colleges are ranked like any other college (owner, 2026-12-20: "include all
  // colleges, grad schools, community colleges"); without them they stay in C, as before.
  const base = isCommunityCollege(c) && !signals ? 'C' : score >= aCut ? 'A' : score >= bCut ? 'B' : 'C'
  const floor = relationship >= 30 ? 'A' : relationship >= 15 ? 'B' : 'C'
  const tier = (base < floor ? base : floor) as 'A' | 'B' | 'C'
  return { score, parts: { contacts, fit, size, interest, ...(c.profile ? { profile } : {}), ...(signals ? { signals } : {}), ...(startWith ? { startWith } : {}), relationship, notes }, tier }
}
