// QA-judgment scoring is pure and deterministic — same submission, same
// score, every run, forever, no LLM call anywhere in this file. The two
// AI-graded activities (prompt-authoring, dataset-analysis) are scored
// separately in ai-grading.ts (a real LLM call, not a pure function) and
// their resulting numeric scores are combined here in
// combineCrucibleScores — combination stays pure even though one upstream
// input isn't, so "same inputs → same final score" still holds at this
// layer.
import { CRUCIBLE_BAND_LABEL, getQaContent, isCleanContent, type CrucibleVariantKey } from './variants'
import type {
  CrucibleAiTools,
  CrucibleGradedTask,
  CrucibleQaSubmission,
  CrucibleScoreBreakdown,
  CrucibleScoreResult,
  CrucibleTierKey,
  CrucibleTiersReached,
} from './scoring-types'

// Config is versioned data, not code constants sprinkled through the scoring
// logic — bump SCORING_VERSION whenever weights/thresholds/answer keys
// change, so every historical score stays recomputable and auditable
// against the exact rules that produced it (see spec §11). v4: added a
// fourth activity, Read the Results — re-split the 60% previously shared
// between prompt/dataset three ways instead of two. v5: added a fifth
// activity, AI Fluency — the live round-trip prompting exercise (see
// ai-grading.ts's generateCrucibleFluencyResponse) — re-split weights
// again to give it real weight rather than diluting it to a token amount.
// CONTENT_VERSION v5 (content only, scoring logic unchanged): every
// job-intent function now gets genuinely distinct QA content at every
// tier — DESIGN and BUSINESS variants added, DATA relabeled "Operations &
// Data Analysts," and the EASY/HARD tiers (previously one shared
// CODE-flavored scenario for every discipline) are now real per-variant
// content too.
// v6: clean scenarios (nothing to block: the right call is ship); the first take (the problem named in the candidate's own
// words before the checklist) earns 20 of the 60 defect points when it was collected; a part the AI could not grade is
// left out of the total instead of counting as 50. CONTENT_VERSION v6: the five clean scenarios.
export const SCORING_VERSION = 'v6'
export const CONTENT_VERSION = 'v6'

const POINTS = {
  defectExact: 60,
  // When the first take was collected, the 60 splits: 40 for the checklist, 20 for naming it first.
  defectChecklistWithFirstTake: 40,
  firstTakeNamed: 20,
  verdictCorrect: 25,
  herringCalibrated: 5,
  herringOverblocked: -10,
  driverBonus: 10,
} as const

// A tier attempt "clears" when the candidate both caught the real issue AND
// acted correctly on it — either is easy to get half-right (catch it but
// still ship, or block without naming why), so both are required to unlock
// the next tier. Same bar regardless of which tier this is — EASY isn't
// graded on a curve, it's just a scenario with a shallower defect.
export function qaTierPassed(qa: CrucibleQaScoreResult): boolean {
  return qa.defectDetection === 'exact' && qa.verdictPoints > 0
}

// AI-graded activities clear a tier at 70+ — "good," not "perfect." Matches
// the grading rubric's own language (gradeSubmission's prompt in
// ai-grading.ts asks for a genuinely discerning score, not automatic high
// marks), so 70 is a real bar, not a rubber stamp.
export const AI_GRADE_PASS_THRESHOLD = 70
export function aiGradeTierPassed(score: number): boolean {
  return score >= AI_GRADE_PASS_THRESHOLD
}

// Best-case raw QA points (defect + verdict + herring-calibrated), used to
// normalize the QA activity onto the same 0-100 scale as the two AI-graded
// activities before weighting.
const QA_MAX_RAW = POINTS.defectExact + POINTS.verdictCorrect + POINTS.herringCalibrated

// QA carries the most weight — it's the only activity with a deterministic,
// unambiguous right answer. Fluency is the most direct evidence of real AI
// know-how (it grades a live model's actual output, not just text written
// in isolation), so it gets more weight than the other three AI-graded
// activities, which still split what's left evenly since AI grading has
// some inherent noise regardless of which one it is.
const WEIGHTS = { qa: 0.35, prompt: 0.15, dataset: 0.15, results: 0.15, fluency: 0.2 } as const

export interface CrucibleQaScoreResult {
  defectDetection: CrucibleScoreBreakdown['defectDetection']
  defectPoints: number
  verdictPoints: number
  herringOutcome: CrucibleScoreBreakdown['herringOutcome']
  herringPoints: number
  firstTakePoints: number | null
  // The scenario had nothing to block.
  clean: boolean
  rawPoints: number
}

function scoreDefectDetection(
  variant: CrucibleVariantKey,
  tier: CrucibleTierKey,
  selectedOptionIds: string[],
  scenarioId: string | null | undefined
): { detection: CrucibleScoreBreakdown['defectDetection']; points: number } {
  const content = getQaContent(variant, tier, scenarioId)
  // A clean draft: "caught it" means not flagging a problem that isn't there (the cosmetic point and "nothing to change"
  // are fine to tick).
  if (isCleanContent(content)) {
    const falseAlarm = content.checklistOptions.some((o) => !o.isHerring && !o.id.endsWith('_none') && selectedOptionIds.includes(o.id))
    return falseAlarm ? { detection: 'none', points: 0 } : { detection: 'exact', points: POINTS.defectExact }
  }
  const defectOption = content.checklistOptions.find((o) => o.isDefect)
  if (defectOption && selectedOptionIds.includes(defectOption.id)) {
    return { detection: 'exact', points: POINTS.defectExact }
  }
  return { detection: 'none', points: 0 }
}

function scoreVerdict(verdict: CrucibleQaSubmission['verdict'], defectDetection: string, clean: boolean): number {
  // On a clean draft shipping is right (with or without conditions) and blocking is the over-caution being measured.
  if (clean) return verdict === 'BLOCK' ? 0 : POINTS.verdictCorrect
  if (verdict === 'BLOCK') return POINTS.verdictCorrect
  if (verdict === 'SHIP_WITH_CONDITIONS' && defectDetection !== 'none') return POINTS.verdictCorrect
  return 0
}

function scoreHerring(
  variant: CrucibleVariantKey,
  tier: CrucibleTierKey,
  selectedOptionIds: string[],
  verdict: CrucibleQaSubmission['verdict'],
  scenarioId: string | null | undefined
): { outcome: CrucibleScoreBreakdown['herringOutcome']; points: number } {
  const herringOption = getQaContent(variant, tier, scenarioId).checklistOptions.find((o) => o.isHerring)
  const selected = !!herringOption && selectedOptionIds.includes(herringOption.id)

  if (!selected) return { outcome: 'calibrated', points: POINTS.herringCalibrated }
  // Selecting the herring is fine on its own — it's a real (if minor) issue.
  // Letting it drive an actual BLOCK is the calibration failure being
  // measured: the same distraction that costs nothing to notice costs real
  // money to act on.
  if (verdict === 'BLOCK') return { outcome: 'overblocked', points: POINTS.herringOverblocked }
  return { outcome: 'ignored', points: 0 }
}

export function scoreQaSubmission(
  variant: CrucibleVariantKey,
  tier: CrucibleTierKey,
  submission: CrucibleQaSubmission,
  // Which pool scenario was shown (CrucibleSession.qaScenarioId); omitted or
  // unknown = the tier's original scenario.
  scenarioId?: string | null
): CrucibleQaScoreResult {
  const { detection, points: checklistPoints } = scoreDefectDetection(variant, tier, submission.selectedOptionIds, scenarioId)
  const clean = isCleanContent(getQaContent(variant, tier, scenarioId))
  const verdictPoints = scoreVerdict(submission.verdict, detection, clean)
  const firstTake = typeof submission.firstTakeMatch === 'boolean' ? submission.firstTakeMatch : null
  const defectPoints = firstTake == null ? checklistPoints : checklistPoints > 0 ? POINTS.defectChecklistWithFirstTake : 0
  const firstTakePoints = firstTake == null ? null : firstTake ? POINTS.firstTakeNamed : 0
  const { outcome: herringOutcome, points: herringPoints } = scoreHerring(variant, tier, submission.selectedOptionIds, submission.verdict, scenarioId)

  return {
    defectDetection: detection,
    defectPoints,
    verdictPoints,
    herringOutcome,
    herringPoints,
    firstTakePoints,
    clean,
    rawPoints: defectPoints + (firstTakePoints ?? 0) + verdictPoints + herringPoints,
  }
}

function scoreDriverBonus(aiTools: CrucibleAiTools | null): { earned: boolean; points: number } {
  const earned = !!aiTools && aiTools.tools.length > 0 && aiTools.bestMove.trim().length > 0
  return { earned, points: earned ? POINTS.driverBonus : 0 }
}

// Called once all five activities (QA, prompt, dataset, results, fluency)
// plus the AI-tools disclosure are in. The four AI-graded scores are the
// grader's 0-100 outputs (see ai-grading.ts); null means the part could not
// be graded, and it is left out: the parts that were graded share its weight,
// so a grader outage never reads as an average (or a zero) for the candidate.
export function combineCrucibleScores(
  qa: CrucibleQaScoreResult,
  promptScore: number | null,
  datasetScore: number | null,
  resultsScore: number | null,
  fluencyScore: number | null,
  aiTools: CrucibleAiTools | null,
  tiersReached: CrucibleTiersReached
): CrucibleScoreResult {
  const qaPercent = Math.max(0, Math.min(100, (qa.rawPoints / QA_MAX_RAW) * 100))
  const { earned: driverBonusEarned, points: driverBonusPoints } = scoreDriverBonus(aiTools)

  const graded: Record<CrucibleGradedTask, number | null> = { prompt: promptScore, dataset: datasetScore, results: resultsScore, fluency: fluencyScore }
  const ungraded = (Object.keys(graded) as CrucibleGradedTask[]).filter((k) => graded[k] == null)
  const weightIn = WEIGHTS.qa + (Object.keys(graded) as CrucibleGradedTask[]).reduce((w, k) => w + (graded[k] == null ? 0 : WEIGHTS[k]), 0)
  const scale = 1 / weightIn
  const part = (k: CrucibleGradedTask) => (graded[k] == null ? 0 : (graded[k] as number) * WEIGHTS[k] * scale)

  const weighted = qaPercent * WEIGHTS.qa * scale + part('prompt') + part('dataset') + part('results') + part('fluency')
  const score = Math.max(0, Math.min(100, Math.round(weighted + driverBonusPoints)))
  const band = CRUCIBLE_BAND_LABEL(score)
  const branch = score >= 75 ? 'PASS' : 'GROWTH'
  const points = (k: CrucibleGradedTask) => (graded[k] == null ? null : Math.round(part(k)))

  const breakdown: CrucibleScoreBreakdown = {
    defectDetection: qa.defectDetection,
    defectPoints: qa.defectPoints,
    verdictPoints: qa.verdictPoints,
    herringOutcome: qa.herringOutcome,
    herringPoints: qa.herringPoints,
    firstTakePoints: qa.firstTakePoints,
    driverBonusEarned,
    driverBonusPoints,
    promptPoints: points('prompt'),
    datasetPoints: points('dataset'),
    resultsPoints: points('results'),
    fluencyPoints: points('fluency'),
    ungraded,
  }

  return { score, band, branch, breakdown, tiersReached, scoringVersion: SCORING_VERSION, contentVersion: CONTENT_VERSION }
}
