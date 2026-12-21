// Track keys and labels: no scenario content, so browser code can import this without pulling in the
// answer keys (variants.ts holds every scenario with its real defect marked and must stay on the server).

export type CrucibleVariantKey = 'CODE' | 'MARKETING' | 'DATA' | 'DESIGN' | 'BUSINESS'
export type CrucibleJobIntentKey = 'TECH' | 'MARKETING' | 'DATA' | 'DESIGN' | 'BUSINESS' | 'UNSURE'

// Job-intent fork routing — every intent now gets its own genuinely
// distinct variant (previously DESIGN/BUSINESS silently shared MARKETING/
// DATA's content, and UNSURE shared CODE's — see git history for the prior
// mapping). Only CODE/TECH ever asks a candidate to review actual code;
// UNSURE routes to BUSINESS as a discipline-neutral default rather than
// code, so "not sure yet" never implies a tech test. The raw pick is stored
// separately (CrucibleSession.jobIntent) from the routed variant for the
// intent x score x degree-field research query.
export const JOB_INTENT_TO_VARIANT: Record<CrucibleJobIntentKey, CrucibleVariantKey> = {
  TECH: 'CODE',
  MARKETING: 'MARKETING',
  DATA: 'DATA',
  DESIGN: 'DESIGN',
  BUSINESS: 'BUSINESS',
  UNSURE: 'BUSINESS',
}

// Candidate-facing labels for the 6 job-intent tracks — matches
// CrucibleTestFlow.tsx's own JOB_INTENT_OPTIONS copy exactly. Exported here
// (rather than only living as that component's local const) so the public
// leaderboard, which needs the same labels, doesn't duplicate the strings.
export const CRUCIBLE_JOB_INTENT_LABEL: Record<CrucibleJobIntentKey, string> = {
  TECH: 'Tech / Software',
  MARKETING: 'Marketing / Content',
  DATA: 'Data / Analytics',
  DESIGN: 'Design / Creative',
  BUSINESS: 'Business / Ops',
  UNSURE: 'Not sure yet',
}

