// Shared types for Crucible's scoring engine — kept separate from
// scoring.ts (the pure QA-judgment scoring), ai-grading.ts (the AI-graded
// prompt/dataset activities), and variants.ts (the content) so all can be
// imported independently without circularity.

// A fixed, universal taxonomy — identical across every variant/discipline —
// tags each checklist option's underlying issue category for analytics.
// Never shown to the candidate directly; the checklist option labels are
// the candidate-facing text (see CrucibleChecklistOption in variants.ts).
export type CrucibleMechanism =
  | 'DATA_LOST_WRONG_NEVER_SAVED'
  | 'CLAIM_FALSE_UNVERIFIABLE'
  | 'SECURITY_PRIVACY_RISK'
  | 'LOGIC_EDGE_CASE_ERROR'
  | 'STYLE_CLUTTER'
  | 'USABILITY_ACCESSIBILITY_ISSUE'

export type CrucibleVerdictValue = 'SHIP' | 'BLOCK' | 'SHIP_WITH_CONDITIONS'

// The difficulty ladder — every activity starts at EASY. Clearing a tier
// (see qaTierPassed/aiGradeTierPassed in scoring.ts) reveals the next tier's
// scenario for that SAME activity; not clearing it, or already being at
// HARD, moves on to the next activity instead. Tier reached is a real
// hiring signal shown alongside the score, not just a difficulty label.
export type CrucibleTierKey = 'EASY' | 'MEDIUM' | 'HARD'
export const CRUCIBLE_TIER_ORDER: CrucibleTierKey[] = ['EASY', 'MEDIUM', 'HARD']

export interface CrucibleAiTools {
  tools: string[]
  bestMove: string
}

// ── QA judgment activity (deterministic, no LLM — see scoring.ts) ──
export interface CrucibleQaSubmission {
  selectedOptionIds: string[]
  verdict: CrucibleVerdictValue
  // Whether the candidate's own first take (written before the checklist appeared) named the real problem, or on a clean
  // draft said it was fine. undefined/null: not collected (older attempts) or the check could not run; the checklist is
  // then scored alone, as before.
  firstTakeMatch?: boolean | null
}

export type CrucibleDefectDetection = 'exact' | 'none'
export type CrucibleHerringOutcome = 'calibrated' | 'ignored' | 'overblocked'

export interface CrucibleScoreBreakdown {
  defectDetection: CrucibleDefectDetection
  defectPoints: number
  verdictPoints: number
  herringOutcome: CrucibleHerringOutcome
  herringPoints: number
  // Points for naming the problem in their own words before the checklist; null when not collected.
  firstTakePoints: number | null
  driverBonusEarned: boolean
  driverBonusPoints: number
  // Populated only once the AI-graded activities have been scored — null
  // until then so a partial (QA-only) score can still be computed/displayed
  // mid-flow without implying the other activities count as zero.
  promptPoints: number | null
  datasetPoints: number | null
  resultsPoints: number | null
  fluencyPoints: number | null
  // Parts that could not be graded: left out of the total (the other parts' weights are scaled up to fill it).
  ungraded: CrucibleGradedTask[]
}

export type CrucibleGradedTask = 'prompt' | 'dataset' | 'results' | 'fluency'

// Highest tier actually reached per activity — the qualitative "how far did
// they get" signal, independent of the numeric score above (a candidate who
// reaches HARD but stumbles the exact-match answer still scores lower than
// a candidate who nails MEDIUM, but reaching HARD at all is itself real
// evidence of depth this app never wants to hide behind one number).
export interface CrucibleTiersReached {
  qa: CrucibleTierKey
  prompt: CrucibleTierKey
  dataset: CrucibleTierKey
}

export interface CrucibleScoreResult {
  score: number
  band: string
  branch: 'PASS' | 'GROWTH'
  breakdown: CrucibleScoreBreakdown
  tiersReached: CrucibleTiersReached
  scoringVersion: string
  contentVersion: string
}

// ── AI-graded activities (prompt-authoring, dataset-analysis) ──
// Real LLM call, not a pure function — see ai-grading.ts. Score is 0-100,
// consistent with the QA activity's own point scale conceptually, but
// summed at a lower weight (see POINTS in scoring.ts).
export interface CrucibleAiGradeResult {
  score: number
  feedback: string
  // true when the part could not be graded (grader error or rate limit): not a
  // real grade, so it is never stored as a score or counted.
  fallback?: boolean
  // Real grading calls this result took (1, or 2 when a near-threshold
  // score was graded twice). Counted into aiGradeCallCount.
  calls?: number
  // Gap between the two grades when it was graded twice; null otherwise.
  disagreement?: number | null
  // Clarity of the writing, 0-100; null on a fallback.
  clarity?: number | null
}
