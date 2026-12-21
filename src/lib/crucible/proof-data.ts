import 'server-only'
import { prisma } from '@/lib/prisma'
import { scoreQaSubmission } from './scoring'
import { buildSkillProfile, type CrucibleSkill } from './skill-profile'
import { getQaContent, CRUCIBLE_JOB_INTENT_LABEL, type CrucibleJobIntentKey, type CrucibleVariantKey } from './variants'
import { BADGE_MIN_SCORE, badgeName } from './proof'
import type { CrucibleTierKey, CrucibleVerdictValue } from './scoring-types'

export interface CrucibleProof {
  sessionId: string
  slug: string
  displayName: string
  variant: CrucibleVariantKey
  trackLabel: string
  score: number
  band: string
  earnedBadge: boolean
  badgeName: string
  publishedAt: Date
  completedAt: Date | null
  email: string | null
  tiers: { qa: CrucibleTierKey; prompt: CrucibleTierKey; dataset: CrucibleTierKey }
  call: { scenarioTitle: string; verdict: CrucibleVerdictValue | null; reason: string | null; caught: boolean }
  skills: CrucibleSkill[]
  weeklyDone: number
  lessonCompleted: boolean
}

// One row by its unique slug (~5 KB) plus a weekly-attempt count. Only a
// published page is returned; an unpublished one reads as not found.
export async function loadCrucibleProof(slug: string): Promise<CrucibleProof | null> {
  if (!/^[A-Za-z0-9_-]{6,16}$/.test(slug)) return null
  const s = await prisma.crucibleSession.findUnique({
    where: { proofSlug: slug },
    select: {
      id: true,
      qaFirstTakeMatch: true,
      proofSlug: true,
      proofPublishedAt: true,
      leaderboardDisplayName: true,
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
      promptScore: true,
      promptTier: true,
      datasetScore: true,
      datasetTier: true,
      resultsScore: true,
      fluencyScore: true,
      aiTools: true,
      aiChatCount: true,
      clarityScores: true,
      lessonCompletedAt: true,
      completedAt: true,
    },
  })
  if (!s || !s.proofSlug || !s.proofPublishedAt || !s.variant || s.score == null) return null

  const weeklyDone = await prisma.crucibleWeeklyAttempt.count({
    where: s.email ? { session: { email: s.email } } : { sessionId: s.id },
  })
  const qa = scoreQaSubmission(
    s.variant,
    s.qaTier,
    { selectedOptionIds: (s.selectedOptionIds as string[] | null) ?? [], verdict: s.verdict ?? 'SHIP' },
    s.qaScenarioId
  )
  const aiTools = (s.aiTools as { tools: string[]; bestMove: string } | null) ?? null
  const content = getQaContent(s.variant, s.qaTier, s.qaScenarioId)

  return {
    sessionId: s.id,
    slug: s.proofSlug,
    displayName: s.leaderboardDisplayName ?? 'A noexperienceneeded.ai candidate',
    variant: s.variant,
    trackLabel: s.jobIntent ? CRUCIBLE_JOB_INTENT_LABEL[s.jobIntent as CrucibleJobIntentKey] : content.label,
    score: s.score,
    band: s.band ?? '',
    earnedBadge: s.score >= BADGE_MIN_SCORE,
    badgeName: badgeName(s.variant),
    publishedAt: s.proofPublishedAt,
    completedAt: s.completedAt,
    email: s.email,
    tiers: { qa: s.qaTier, prompt: s.promptTier, dataset: s.datasetTier },
    call: { scenarioTitle: content.scenarioTitle, verdict: s.verdict, reason: s.qaReason, caught: qa.defectDetection === 'exact' },
    skills: buildSkillProfile({
      qaTier: s.qaTier,
      qaCaughtDefect: qa.defectDetection === 'exact',
      qaOverblocked: qa.herringOutcome === 'overblocked',
      qaClean: qa.clean,
      qaFirstTakeMatch: s.qaFirstTakeMatch,
      qaReason: s.qaReason,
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
  }
}
