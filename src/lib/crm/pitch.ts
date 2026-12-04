/**
 * What we pitch each lead and what stands in the way, in a few words each (owner, 2026-12-04: "for each, say what we are pitching
 * (training, platform, coaching, data, career pivot) and the constraints (needs partners, etc.)").
 *
 * Worked out nightly from what the lead already holds (pipeline, title, the initiative's summary and ask, eligibility, money,
 * deadline, contacts), for the pipelines where we sell something (PITCH_PIPELINES). A lead edited by hand (pitchSetBy = 'HAND') keeps its own. Pure: no reads.
 */

export const PITCH_PIPELINES = ['outplacement', 'workforce_opportunities', 'grants', 'policy_advisers', 'bd_partnerships'] as const

export const OFFERS = ['PLATFORM', 'COACHING', 'TRAINING', 'CAREER_PIVOT', 'OUTPLACEMENT', 'DATA'] as const
export type Offer = (typeof OFFERS)[number]

export const OFFER_LABELS: Record<Offer, string> = {
  PLATFORM: 'Platform',
  COACHING: 'Coaching',
  TRAINING: 'Training',
  CAREER_PIVOT: 'Career pivot',
  OUTPLACEMENT: 'Outplacement',
  DATA: 'Data',
}

export interface PitchInput {
  pipelineKey: string
  /** Title, summary, the initiative's ask, the organization's name: whatever text describes the lead. */
  text: string
  eligibility?: string | null
  preconditions?: string | null
  preconditionLeadTimeDays?: number | null
  /** Workforce initiatives only. */
  moneyKind?: string | null
  level?: string | null
  audience?: string | null
  /** The program's or RFP's deadline. */
  deadline?: Date | null
  /** Named people we could write to. */
  contactCount: number
  now: Date
}

const HAS = {
  PLATFORM: /\b(software|platform|technology|system|saas|licen[cs]e|subscription|portal|app|tool|digital)\b/i,
  COACHING: /\b(coach\w*|mentor\w*|counsel\w*|navigat\w*|case manag\w*|career services?)\b/i,
  TRAINING: /\b(train\w*|upskill\w*|reskill\w*|apprentic\w*|curricul\w*|course\w*|bootcamp|credential\w*|certificat\w*|education|ai literacy)\b/i,
  CAREER_PIVOT: /\b(dislocated|displaced|laid[- ]off|layoffs?|transition\w*|re-?employ\w*|career change|pivot|rapid response|outplacement)\b/i,
  DATA: /\b(data|research|labor market|lmi|analytics|dashboard|study|report|survey)\b/i,
} as const

/** What we sell this lead. Pipeline sets the base; the lead's own words add the rest. */
export function pitchOffers(i: PitchInput): Offer[] {
  const out = new Set<Offer>()
  switch (i.pipelineKey) {
    case 'outplacement': out.add('OUTPLACEMENT').add('COACHING').add('PLATFORM'); break
    case 'workforce_opportunities': out.add('PLATFORM'); if (i.audience !== 'BLUE_COLLAR') out.add('CAREER_PIVOT'); break
    case 'grants': out.add('PLATFORM'); break
    case 'policy_advisers': out.add('DATA'); break
    case 'bd_partnerships': out.add('PLATFORM'); break
    default: return []
  }
  for (const k of ['PLATFORM', 'COACHING', 'TRAINING', 'CAREER_PIVOT', 'DATA'] as const) if (HAS[k].test(i.text)) out.add(k)
  return OFFERS.filter((o) => out.has(o))
}

const MONEY_CONSTRAINT: Record<string, string> = {
  PARTNER_SPEND: 'Money flows through a partner: sell to them',
  BUDGET: 'In a public budget: needs a buyer inside the agency',
  AWARDED: 'Money already awarded: pitch the grantee as a subcontractor',
  NONE: 'No money attached yet',
}

/** What stands between us and the money, most binding first. */
export function pitchConstraints(i: PitchInput): string[] {
  const out: string[] = []
  if (i.eligibility === 'NONPROFIT_ONLY') out.push('Nonprofits only: apply through a nonprofit partner')
  if (i.eligibility === 'PARTNER_OR_RESEARCH') out.push('Needs a partner or research lead')
  if (i.deadline && i.deadline.getTime() < i.now.getTime()) out.push('Deadline passed: pitch the winner as a subcontractor')
  if (i.moneyKind && MONEY_CONSTRAINT[i.moneyKind]) out.push(MONEY_CONSTRAINT[i.moneyKind])
  if (i.level === 'STATE') out.push('Statewide: needs a state agency sponsor')
  if (i.preconditions?.trim()) out.push(i.preconditions.trim().replace(/\|/g, '/').slice(0, 140))
  else if (i.preconditionLeadTimeDays && i.preconditionLeadTimeDays > 0) out.push(`About ${i.preconditionLeadTimeDays} days of setup before we can apply`)
  if (i.contactCount === 0) out.push('No named contact yet')
  return out
}
