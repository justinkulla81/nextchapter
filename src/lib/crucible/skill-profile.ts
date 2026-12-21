// The skill profile: three skills with a 0-100 level and the evidence behind
// them, so no number on a results or proof page is unexplained, plus
// follow-through, which is a record of what the person did and never a number
// (finishing a test is not a measure of character, and a weekly streak says as
// much about someone's free time as their work ethic). Pure
// (no database, no LLM): it reads fields already stored on the session.
// Separate from the headline score (scoring.ts), which it never changes.
import type { CrucibleTierKey } from './scoring-types'
import { CRUCIBLE_TIER_ORDER } from './scoring-types'

export type CrucibleSkillKey = 'judgment' | 'aiFluency' | 'communication' | 'workEthic'

export interface CrucibleSkill {
  key: CrucibleSkillKey
  label: string
  // null when there was nothing to measure (shown as "Not measured"), or for
  // a record (follow-through), which is never scored.
  level: number | null
  // A list of what they did, with no level (follow-through).
  record?: boolean
  // One line on how the level is worked out.
  basis: string
  // Plain lines, each tied to something the candidate did.
  evidence: string[]
}

export interface CrucibleSkillInput {
  qaTier: CrucibleTierKey
  qaCaughtDefect: boolean
  qaOverblocked: boolean
  // The judging draft had nothing to block (the right call was ship).
  qaClean?: boolean
  // Their own first take named the problem before the checklist (null: not collected).
  qaFirstTakeMatch?: boolean | null
  qaReason: string | null
  resultsScore: number | null
  promptScore: number | null
  promptTier: CrucibleTierKey
  datasetScore: number | null
  datasetTier: CrucibleTierKey
  fluencyScore: number | null
  aiTools: { tools: string[]; bestMove: string } | null
  aiChatCount: number
  clarity: { prompt?: number | null; dataset?: number | null; results?: number | null } | null
  finishedAllTasks: boolean
  lessonCompleted: boolean
  weeklyDone: number
}

const TIER_WORD: Record<CrucibleTierKey, string> = { EASY: 'warm-up', MEDIUM: 'standard', HARD: 'hard' }
const tierIndex = (t: CrucibleTierKey) => CRUCIBLE_TIER_ORDER.indexOf(t)

function avg(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === 'number')
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null
}

export function buildSkillProfile(i: CrucibleSkillInput): CrucibleSkill[] {
  // Judgment: the judging task (100 for the real problem caught at the
  // level reached, less for missing it or blocking over the distraction)
  // averaged with the read-the-results grade.
  const qaLevel = (i.qaCaughtDefect ? 70 + tierIndex(i.qaTier) * 15 : 25) - (i.qaOverblocked ? 15 : 0)
  const judgmentEvidence = [
    i.qaClean
      ? i.qaCaughtDefect
        ? `Judged a sound ${TIER_WORD[i.qaTier]} draft safe to ship, without raising false problems.`
        : `Raised problems that weren't there in a sound ${TIER_WORD[i.qaTier]} draft.`
      : i.qaCaughtDefect
        ? `Caught the real problem in the ${TIER_WORD[i.qaTier]} judging scenario.`
        : `Missed the real problem in the ${TIER_WORD[i.qaTier]} judging scenario.`,
    i.qaOverblocked ? 'Blocked over a cosmetic distraction.' : 'Did not block over the cosmetic distraction.',
  ]
  if (i.qaFirstTakeMatch === true) judgmentEvidence.push('Named the right call in their own words before seeing any options.')
  if (i.qaFirstTakeMatch === false) judgmentEvidence.push('Did not name the right call in their own words before seeing the options.')
  if (i.resultsScore != null) judgmentEvidence.push(`Read-the-results call graded ${i.resultsScore}/100.`)
  if (i.qaReason) judgmentEvidence.push(`In their words: “${i.qaReason}”`)

  // AI fluency: the prompt and get-a-better-answer grades.
  const fluencyEvidence: string[] = []
  if (i.promptScore != null) fluencyEvidence.push(`Prompt graded ${i.promptScore}/100, reaching the ${TIER_WORD[i.promptTier]} version.`)
  if (i.fluencyScore != null) fluencyEvidence.push(`Their follow-up got a real AI answer graded ${i.fluencyScore}/100.`)
  if (i.aiTools?.tools.length) fluencyEvidence.push(`Said they used ${i.aiTools.tools.join(', ')}.`)
  if (i.aiChatCount > 0) fluencyEvidence.push(`Sent ${i.aiChatCount} message${i.aiChatCount === 1 ? '' : 's'} to the built-in AI, saved with the result.`)

  // Communication: clarity of their own writing, rated by the grader
  // separately from correctness.
  const clarity = i.clarity ?? {}
  const clarityParts = [
    clarity.prompt != null ? `prompt ${clarity.prompt}` : null,
    clarity.dataset != null ? `analysis ${clarity.dataset}` : null,
    clarity.results != null ? `results call ${clarity.results}` : null,
  ].filter(Boolean)
  const commEvidence = clarityParts.length ? [`Clarity of their writing: ${clarityParts.join(', ')} (out of 100).`] : []
  if (i.qaReason) commEvidence.push('Explained their verdict in one line.')

  // Follow-through: what they chose to do beyond the minimum, listed and not scored.
  const harder = (['qa', 'prompt', 'dataset'] as const).reduce(
    (n, k) => n + tierIndex(k === 'qa' ? i.qaTier : k === 'prompt' ? i.promptTier : i.datasetTier),
    0
  )
  const workEvidence = [
    i.finishedAllTasks ? 'Finished all five tasks.' : 'Did not finish all five tasks.',
    harder > 0 ? `Took on ${harder} harder version${harder === 1 ? '' : 's'} after doing well.` : 'Did not reach a harder version yet.',
  ]
  if (i.qaReason) workEvidence.push('Wrote the optional explanation.')
  if (i.lessonCompleted) workEvidence.push('Completed the lesson.')
  if (i.weeklyDone > 0) workEvidence.push(`Answered ${i.weeklyDone} weekly challenge${i.weeklyDone === 1 ? '' : 's'}.`)

  return [
    {
      key: 'judgment',
      label: 'Judgment',
      level: avg([Math.max(0, Math.min(100, qaLevel)), i.resultsScore]),
      basis: 'The judging task and the read-the-results call, averaged.',
      evidence: judgmentEvidence,
    },
    {
      key: 'aiFluency',
      label: 'AI fluency',
      level: avg([i.promptScore, i.fluencyScore]),
      basis: 'The prompt task and the get-a-better-answer task, averaged.',
      evidence: fluencyEvidence.length ? fluencyEvidence : ['No AI-graded work yet.'],
    },
    {
      key: 'communication',
      label: 'Communication',
      level: avg([clarity.prompt, clarity.dataset, clarity.results]),
      basis: 'How clearly their own writing reads, rated apart from whether it was right.',
      evidence: commEvidence.length ? commEvidence : ['Not measured on this attempt.'],
    },
    {
      key: 'workEthic',
      label: 'Follow-through',
      level: null,
      record: true,
      basis: 'What they chose to do, listed as it happened. Not scored.',
      evidence: workEvidence,
    },
  ]
}
