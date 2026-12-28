import 'server-only'
import {
  CRUCIBLE_FLUENCY_TASK,
  CRUCIBLE_PROMPT_TASK,
  CRUCIBLE_RESULTS_TASK,
  getDatasetTask,
  getQaContent,
  isCleanContent,
  type CrucibleChecklistOption,
  type CrucibleDatasetTaskContent,
  type CrucibleFluencyTaskContent,
  type CruciblePromptTaskContent,
  type CrucibleVariantContent,
  type CrucibleVariantKey,
} from './variants'
import type { CrucibleTierKey } from './scoring-types'

// What the test page's browser code may see. The scenario library (variants.ts) marks the real defect in every scenario
// and holds the grading rubrics and model answers, so it never goes to the browser: the browser gets the one scenario
// being shown, with options as id and label only, and each task without its rubric or model answer. The answers come
// back from the server after the candidate submits (the reveal), the same as the weekly challenge.

export type PublicQaContent = Omit<CrucibleVariantContent, 'checklistOptions' | 'fixExplanation' | 'herringExplanation'> & {
  checklistOptions: { id: string; label: string }[]
}
export type PublicPromptTask = Omit<CruciblePromptTaskContent, 'gradingRubric' | 'strongAnswer'>
export type PublicDatasetTask = Omit<CrucibleDatasetTaskContent, 'gradingRubric' | 'strongAnswer'>
export type PublicFluencyTask = Omit<CrucibleFluencyTaskContent, 'gradingRubric' | 'strongAnswer'>

export interface CrucibleTaskView {
  qa: PublicQaContent
  prompt: PublicPromptTask
  dataset: PublicDatasetTask
  results: PublicDatasetTask
  fluency: PublicFluencyTask
}

// Shown after a judging answer: which option was which, and why.
export interface CrucibleQaReveal {
  options: Pick<CrucibleChecklistOption, 'id' | 'label' | 'isDefect' | 'isHerring'>[]
  fixExplanation: string
  herringExplanation: string
  // Nothing in the draft should have stopped it shipping.
  clean: boolean
}

export function publicQaContent(c: CrucibleVariantContent): PublicQaContent {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { checklistOptions, fixExplanation, herringExplanation, ...rest } = c
  return { ...rest, checklistOptions: checklistOptions.map((o) => ({ id: o.id, label: o.label })) }
}

export function qaReveal(c: CrucibleVariantContent): CrucibleQaReveal {
  return {
    options: c.checklistOptions.map((o) => ({ id: o.id, label: o.label, isDefect: o.isDefect, isHerring: o.isHerring })),
    fixExplanation: c.fixExplanation,
    herringExplanation: c.herringExplanation,
    clean: isCleanContent(c),
  }
}

function strip<T extends { gradingRubric: string; strongAnswer: string[] }>(t: T): Omit<T, 'gradingRubric' | 'strongAnswer'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { gradingRubric, strongAnswer, ...rest } = t
  return rest
}

export function buildTaskView(s: {
  variant: CrucibleVariantKey
  qaTier: CrucibleTierKey
  qaScenarioId: string | null
  promptTier: CrucibleTierKey
  datasetTier: CrucibleTierKey
  datasetTaskId: string | null
}): CrucibleTaskView {
  return {
    qa: publicQaContent(getQaContent(s.variant, s.qaTier, s.qaScenarioId)),
    prompt: strip(CRUCIBLE_PROMPT_TASK[s.promptTier]),
    dataset: strip(getDatasetTask(s.datasetTier, s.datasetTaskId)),
    results: strip(CRUCIBLE_RESULTS_TASK),
    fluency: strip(CRUCIBLE_FLUENCY_TASK),
  }
}

// The model answers, sent only with the grade of the task they belong to.
export const strongAnswer = {
  prompt: (tier: CrucibleTierKey) => CRUCIBLE_PROMPT_TASK[tier].strongAnswer,
  dataset: (tier: CrucibleTierKey, datasetTaskId: string | null) => getDatasetTask(tier, datasetTaskId).strongAnswer,
  results: () => CRUCIBLE_RESULTS_TASK.strongAnswer,
  fluency: () => CRUCIBLE_FLUENCY_TASK.strongAnswer,
}
