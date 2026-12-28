import 'server-only'
import { prisma } from '@/lib/prisma'
import { scoreQaSubmission } from '@/lib/crucible/scoring'
import { buildSkillProfile, type CrucibleSkill } from '@/lib/crucible/skill-profile'
import {
  getDatasetTask,
  CRUCIBLE_FLUENCY_TASK,
  CRUCIBLE_JOB_INTENT_LABEL,
  CRUCIBLE_PROMPT_TASK,
  CRUCIBLE_RESULTS_TASK,
  CRUCIBLE_VARIANTS,
  getQaContent,
  type CrucibleJobIntentKey,
  type CrucibleVariantKey,
} from '@/lib/crucible/variants'
import type { CrucibleTierKey, CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import { BASE_CANDIDATE_WHERE, hardestTier, type HiringOutcomeValue } from './candidate-filters'

export interface EmployerCandidateTask {
  key: 'prompt' | 'dataset' | 'results' | 'fluency'
  title: string
  tier: CrucibleTierKey | null
  instructions: string
  score: number | null
  feedback: string | null
  submission: string | null
  // The live AI's reply to the candidate's follow-up (fluency task only).
  aiResponse?: string | null
}

export interface EmployerCandidateProfile {
  id: string
  score: number
  band: string
  trackLabel: string
  hiringFor: string | null
  location: string | null
  gradYear: number | null
  availability: string | null
  aiTools: { tools: string[]; bestMove: string } | null
  tiers: { qa: CrucibleTierKey; prompt: CrucibleTierKey; dataset: CrucibleTierKey }
  hardest: CrucibleTierKey
  attemptNumber: number
  laterAttempts: number
  completedAt: Date | null
  skills: CrucibleSkill[]
  weeklyDone: number
  lessonCompleted: boolean
  // False for candidates who agreed to share only their resume: the page
  // then shows scores and skills, never their answers or AI conversation.
  workShared: boolean
  call: {
    scenarioTitle: string
    verdict: CrucibleVerdictValue | null
    reason: string | null
    caught: boolean
    overblocked: boolean
    picked: { label: string; isDefect: boolean }[]
    missed: string[]
  } | null
  tasks: EmployerCandidateTask[]
  conversation: { task: string; role: string; content: string }[]
  outcome: HiringOutcomeValue | null
  contestEntries: { contestId: string; title: string; status: string; aiScore: number | null }[]
}

const MAX_CHAIN = 10
const MAX_MESSAGES = 120

// One candidate, for the signed-in employer. Reads one session row, its
// AI messages (bounded), the employer's own outcome and contest entries
// for it, and a short walk up the retry chain: a few KB a view.
export async function loadEmployerCandidateProfile(sessionId: string, employerId: string): Promise<EmployerCandidateProfile | null> {
  const s = await prisma.crucibleSession.findFirst({
    where: { id: sessionId, ...BASE_CANDIDATE_WHERE },
    select: {
      id: true,
      qaFirstTakeMatch: true,
      email: true,
      variant: true,
      jobIntent: true,
      score: true,
      band: true,
      qaTier: true,
      qaScenarioId: true,
      selectedOptionIds: true,
      verdict: true,
      qaReason: true,
      promptSubmission: true,
      promptScore: true,
      promptFeedback: true,
      promptTier: true,
      datasetSubmission: true,
      datasetScore: true,
      datasetFeedback: true,
      datasetTier: true,
      datasetTaskId: true,
      resultsSubmission: true,
      resultsScore: true,
      resultsFeedback: true,
      fluencySubmission: true,
      fluencyResponse: true,
      fluencyScore: true,
      fluencyFeedback: true,
      aiTools: true,
      aiChatCount: true,
      clarityScores: true,
      lessonCompletedAt: true,
      completedAt: true,
      workShareConsentAt: true,
      locationCity: true,
      locationState: true,
      gradYear: true,
      availability: true,
      retryOfId: true,
      _count: { select: { retries: true } },
    },
  })
  if (!s || !s.variant || s.score == null) return null

  let attemptNumber = 1
  let parent = s.retryOfId
  while (parent && attemptNumber < MAX_CHAIN) {
    const p = await prisma.crucibleSession.findUnique({ where: { id: parent }, select: { retryOfId: true } })
    attemptNumber++
    parent = p?.retryOfId ?? null
  }

  const workShared = !!s.workShareConsentAt
  const [weeklyDone, outcome, entries, messages] = await Promise.all([
    prisma.crucibleWeeklyAttempt.count({ where: s.email ? { session: { email: s.email } } : { sessionId: s.id } }),
    prisma.crucibleHiringOutcome.findUnique({
      where: { employerId_sessionId: { employerId, sessionId: s.id } },
      select: { status: true },
    }),
    prisma.crucibleContestEntry.findMany({
      where: { sessionId: s.id, contest: { employerId } },
      select: { contestId: true, status: true, aiScore: true, contest: { select: { title: true } } },
      take: 20,
    }),
    workShared
      ? prisma.crucibleAiMessage.findMany({
          where: { sessionId: s.id },
          orderBy: { createdAt: 'asc' },
          take: MAX_MESSAGES,
          select: { task: true, role: true, content: true },
        })
      : Promise.resolve([]),
  ])

  const qa = scoreQaSubmission(
    s.variant,
    s.qaTier,
    { selectedOptionIds: (s.selectedOptionIds as string[] | null) ?? [], verdict: s.verdict ?? 'SHIP' },
    s.qaScenarioId
  )
  const content = getQaContent(s.variant, s.qaTier, s.qaScenarioId)
  const picked = new Set((s.selectedOptionIds as string[] | null) ?? [])
  const aiTools = (s.aiTools as { tools: string[]; bestMove: string } | null) ?? null
  const caught = qa.defectDetection === 'exact'

  const tasks: EmployerCandidateTask[] = [
    {
      key: 'prompt',
      title: 'Write the prompt',
      tier: s.promptTier,
      instructions: CRUCIBLE_PROMPT_TASK[s.promptTier].instructions,
      score: s.promptScore,
      feedback: s.promptFeedback,
      submission: workShared ? s.promptSubmission : null,
    },
    {
      key: 'dataset',
      title: 'Find the insight in the data',
      tier: s.datasetTier,
      instructions: getDatasetTask(s.datasetTier, s.datasetTaskId).instructions,
      score: s.datasetScore,
      feedback: s.datasetFeedback,
      submission: workShared ? s.datasetSubmission : null,
    },
    {
      key: 'results',
      title: 'Read the results',
      tier: null,
      instructions: CRUCIBLE_RESULTS_TASK.instructions,
      score: s.resultsScore,
      feedback: s.resultsFeedback,
      submission: workShared ? s.resultsSubmission : null,
    },
    {
      key: 'fluency',
      title: 'Push the AI past a generic answer',
      tier: null,
      instructions: CRUCIBLE_FLUENCY_TASK.instructions,
      score: s.fluencyScore,
      feedback: s.fluencyFeedback,
      submission: workShared ? s.fluencySubmission : null,
      aiResponse: workShared ? s.fluencyResponse : null,
    },
  ]

  return {
    id: s.id,
    score: s.score,
    band: s.band ?? '',
    trackLabel: CRUCIBLE_VARIANTS[s.variant as CrucibleVariantKey]?.label ?? s.variant,
    hiringFor: s.jobIntent ? CRUCIBLE_JOB_INTENT_LABEL[s.jobIntent as CrucibleJobIntentKey] : null,
    location: [s.locationCity, s.locationState].filter(Boolean).join(', ') || null,
    gradYear: s.gradYear,
    availability: s.availability,
    aiTools,
    tiers: { qa: s.qaTier, prompt: s.promptTier, dataset: s.datasetTier },
    hardest: hardestTier(s.qaTier, s.promptTier, s.datasetTier),
    attemptNumber,
    laterAttempts: s._count.retries,
    completedAt: s.completedAt,
    skills: buildSkillProfile({
      qaTier: s.qaTier,
      qaCaughtDefect: caught,
      qaOverblocked: qa.herringOutcome === 'overblocked',
      qaClean: qa.clean,
      qaFirstTakeMatch: s.qaFirstTakeMatch,
      qaReason: workShared ? s.qaReason : null,
      resultsScore: s.resultsScore,
      promptScore: s.promptScore,
      promptTier: s.promptTier,
      datasetScore: s.datasetScore,
      datasetTier: s.datasetTier,
      fluencyScore: s.fluencyScore,
      aiTools,
      aiChatCount: s.aiChatCount,
      clarity: s.clarityScores as { prompt?: number; dataset?: number; results?: number } | null,
      finishedAllTasks: s.fluencyScore != null,
      lessonCompleted: !!s.lessonCompletedAt,
      weeklyDone,
    }),
    weeklyDone,
    lessonCompleted: !!s.lessonCompletedAt,
    workShared,
    call: workShared
      ? {
          scenarioTitle: content.scenarioTitle,
          verdict: s.verdict,
          reason: s.qaReason,
          caught,
          overblocked: qa.herringOutcome === 'overblocked',
          picked: content.checklistOptions.filter((o) => picked.has(o.id)).map((o) => ({ label: o.label, isDefect: o.isDefect })),
          missed: content.checklistOptions.filter((o) => o.isDefect && !picked.has(o.id)).map((o) => o.label),
        }
      : null,
    tasks,
    conversation: messages,
    outcome: (outcome?.status as HiringOutcomeValue | undefined) ?? null,
    contestEntries: entries.map((e) => ({ contestId: e.contestId, title: e.contest.title, status: e.status, aiScore: e.aiScore })),
  }
}
