/**
 * The requirements profile: what the document reader pulls out of an RFP, RFQ, RFI or grant notice.
 * Every group carries `quote`, the sentence it came from, so a verdict can be checked against the document.
 * Pure (zod schema and types only).
 */
import { z } from 'zod'

const yesNo = z.enum(['YES', 'NO', 'UNCLEAR'])

const lineEligibility = z.object({
  eligible: yesNo.describe('Could this service be what is bought or funded here (as prime or as a named sub)?'),
  why: z.string().describe('One plain sentence.'),
})

/**
 * The schema is built twice from one definition. `profileSchema` is the stored shape: a text field the document does not state is
 * null. `wireProfileSchema` is what the model is asked to fill: the API refuses a schema with more than 16 nullable fields
 * (2026-12-23: "too many parameters with union types", every read failed), so there a not-stated text field is an empty string,
 * and `fromWire` turns it back into null.
 */
function build<T extends z.ZodType<string | null>>(text: (desc?: string) => T) {
  const quote = text('The sentence in the document this came from, verbatim, or not stated.')
  return z.object({
  isSolicitation: z.boolean().describe('False when the document is not something anyone applies or bids to: a form, a Q&A answer, a guidance letter, a listing page with nothing open, a past award.'),
  kind: z.enum(['RFP', 'RFQ', 'RFI', 'GRANT', 'FORECAST', 'ACCELERATOR', 'CONTEST', 'TRAINING_LIST', 'OTHER']),
  status: z.enum(['OPEN', 'CLOSED', 'UNCLEAR']),
  title: z.string(),
  issuer: text(),
  state: text('Two-letter state the work is in; empty if national.'),
  summary: z.string().describe('Two sentences: what is being bought or funded, for whom.'),

  dates: z.object({
    due: text('ISO date (YYYY-MM-DD) proposals are due; empty if rolling or not stated.'),
    dueText: text('As written, with time and time zone.'),
    questionsDue: text('ISO date.'),
    preBidConference: text('Date, and whether attendance is required.'),
    rolling: z.boolean(),
  }),
  submission: z.object({
    method: text('Email address, portal name and link, or mail address.'),
    format: text('File format, signatures, subject line, copies.'),
    pageLimit: text(),
  }),

  whoCanApply: z.object({
    applicantTypes: z.array(z.string()).describe('As stated: e.g. nonprofits, for-profit firms, colleges, local governments, individuals.'),
    forProfitAllowed: z.enum(['YES', 'IMPLICIT', 'NO', 'UNCLEAR']).describe('IMPLICIT when open to "consultants or firms" or "vendors" without saying for-profit.'),
    collegesOnly: z.boolean().describe('Only colleges or universities (or school districts) can apply or receive the money.'),
    individualsOnly: z.boolean(),
    quote,
  }),

  trainingList: z.object({
    required: yesNo.describe('Must the provider be on an Eligible Training Provider List (ETPL) or another approved-provider or vendor list to be paid?'),
    listName: text(),
    howToGetOn: text('What the document says about getting on the list, if anything.'),
    quote,
  }),

  subcontracting: z.object({
    allowed: z.enum(['YES', 'LIMITED', 'NO', 'UNCLEAR']),
    limit: text('e.g. "up to 25% of the award".'),
    expectedPrimes: z.array(z.string()).describe('Who is expected to apply or lead, by type or name.'),
    quote,
  }),

  place: z.object({
    inStateRequired: z.boolean().describe('Bidder must be located or headquartered in the state.'),
    registrationRequired: text('State vendor or Secretary of State registration required, as stated.'),
    inStatePreference: z.boolean(),
    regionalKnowledgeScored: z.boolean(),
    onSiteRequired: z.boolean().describe('Staff must work on site, run a job center, or teach in person.'),
    remoteAllowed: yesNo,
    quote,
  }),

  serviceLines: z.object({
    training: lineEligibility,
    software: lineEligibility,
    coaching: lineEligibility,
  }),

  trainees: z.object({
    who: text('The people served or trained: age, status (dislocated, youth, incumbent), occupations, level.'),
    includesProfessionals: yesNo.describe('Are white-collar, managerial or professional workers among them?'),
    youthOnly: z.boolean(),
    count: text('Number of participants, if stated.'),
  }),
  trainingSubject: text('What is being trained or delivered: skills, occupations, credentials.'),
  results: z.object({
    measures: z.array(z.string()).describe('Outcome measures and targets as stated (e.g. "employment Q2 after exit 80.5%").'),
    payTiedToResults: z.boolean(),
  }),

  requirements: z.object({
    yearsInBusinessMin: z.number().nullable(),
    pastPerformanceRequired: text('e.g. "2 years of WIOA youth outcomes".'),
    soc2: z.enum(['REQUIRED', 'PREFERRED', 'NOT_MENTIONED']),
    securityOther: text('Other security or privacy standards named (NIST, FedRAMP, state standards, HIPAA, FERPA).'),
    accessibility: text('WCAG level, Section 508, VPAT.'),
    insurance: z.array(z.object({ line: z.string(), amount: z.string() })),
    certificationsRequired: z.array(z.string()).describe('Licenses or business certifications required.'),
    bonusCertifications: z.array(z.string()).describe('Certifications that earn points (HUB, MBE...).'),
    samUeiRequired: z.boolean(),
    auditRequired: z.boolean().describe('Single audit or audited financial statements required.'),
    matchRequired: text('Cost share or match, as stated.'),
    otherKnockouts: z.array(z.string()).describe('Any other condition that would disqualify a bidder (bankruptcy, tax standing, background checks...).'),
    quote,
  }),

  money: z.object({
    contractType: text('Fixed price, deliverable-based, per participant, hourly not-to-exceed, cost-reimbursement, grant.'),
    ceilingUsd: z.number().nullable().describe('Total available or not-to-exceed, in dollars.'),
    term: text(),
    paidAfterSpending: z.boolean().describe('Cost-reimbursement with no advance.'),
    rateCaps: text(),
    quote,
  }),

  incumbentsOrPastWinners: z.array(z.string()).describe('Vendors or providers the document names as current or past holders or winners.'),

  scoring: z.array(z.object({ criterion: z.string(), points: z.number().nullable() })),
  minimumScore: text(),

  responseComponents: z.array(z.object({
    name: z.string(),
    type: z.enum(['NARRATIVE', 'BUDGET', 'FORM', 'CERTIFICATION', 'REFERENCES', 'RESUMES', 'ATTACHMENT', 'OTHER']),
    pageLimit: text(),
    required: z.boolean(),
  })).describe('Every section, form and attachment the response must contain, in the order required.'),

  contact: z.object({ name: text(), email: text(), phone: text() }),
  })
}

export const profileSchema = build((desc) => (desc ? z.string().nullable().describe(desc) : z.string().nullable()))
export const wireProfileSchema = build((desc) => z.string().describe(desc ? `${desc} Empty string when not stated.` : 'Empty string when not stated.'))

export type Profile = z.infer<typeof profileSchema>

type Def = { type: string; shape?: Record<string, z.ZodType>; element?: z.ZodType; innerType?: z.ZodType }
const defOf = (s: z.ZodType) => (s as unknown as { _zod: { def: Def } })._zod.def

/** Walk the stored schema next to a model answer: a nullable text field the model left empty ("") becomes null. */
function emptyToNull(schema: z.ZodType, value: unknown): unknown {
  const def = defOf(schema)
  if (def.type === 'nullable') {
    if (typeof value === 'string' && !value.trim()) return null
    return def.innerType ? emptyToNull(def.innerType, value) : value
  }
  if (def.type === 'object' && def.shape && value && typeof value === 'object' && !Array.isArray(value)) {
    const out: Record<string, unknown> = { ...(value as Record<string, unknown>) }
    for (const [k, sub] of Object.entries(def.shape)) if (k in out) out[k] = emptyToNull(sub, out[k])
    return out
  }
  if (def.type === 'array' && def.element && Array.isArray(value)) return value.map((v) => emptyToNull(def.element!, v))
  return value
}

/** A model answer to `wireProfileSchema` as a stored profile. Throws when it does not fit. */
export function fromWire(value: unknown): Profile {
  return profileSchema.parse(emptyToNull(profileSchema, value))
}
