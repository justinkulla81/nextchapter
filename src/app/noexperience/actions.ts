'use server'

import { findOpenCohort } from '@/lib/crucible/partners/cohort-data'
import { recordScenarioAnswer, safeRetiredScenarioIds } from '@/lib/crucible/library'
import { isCrucibleIndustry } from '@/lib/crucible/scenarios/industries'
import { isValidAvailability, isValidGradYear, isValidStateCode } from '@/lib/crucible/employers/candidate-filters'
import { cookies } from 'next/headers'
import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { getClientIp } from '@/lib/http/client-ip'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { aiGradeTierPassed, combineCrucibleScores, qaTierPassed, scoreQaSubmission } from '@/lib/crucible/scoring'
import {
  gradeCrucibleDatasetTask,
  gradeCruciblePromptTask,
  gradeCrucibleResultsTask,
  gradeCrucibleFluencyTask,
  generateCrucibleFluencyResponse,
  judgeCrucibleFirstTake,
  UNGRADED_FEEDBACK,
} from '@/lib/crucible/ai-grading'
import { buildTaskView, qaReveal, strongAnswer, type CrucibleQaReveal, type CrucibleTaskView } from '@/lib/crucible/task-view'
import { sendCrucibleScoreUpdatedEmail } from '@/lib/email/send-crucible-score-updated'
import { checkCrucibleAiRateLimit } from '@/lib/crucible/rate-limit'
import { GRADE_DISAGREEMENT_POINTS } from '@/lib/crucible/ai-grading'
import {
  generateCrucibleWorkspaceReply,
  WORKSPACE_MAX_MESSAGE_CHARS,
  WORKSPACE_MAX_USER_MESSAGES_PER_TASK,
  type CrucibleWorkspaceTask,
} from '@/lib/crucible/ai-workspace'
import { buildSkillProfile, type CrucibleSkill } from '@/lib/crucible/skill-profile'
import { weeklyChallenge } from '@/lib/crucible/weekly'
import { proofUrl } from '@/lib/crucible/proof'
import { randomBytes } from 'node:crypto'
import { JOB_INTENT_TO_VARIANT, getQaContent, pickDatasetTaskId, pickQaScenarioId, type CrucibleJobIntentKey, type CrucibleVariantKey } from '@/lib/crucible/variants'
import { CRUCIBLE_TIER_ORDER, type CrucibleGradedTask, type CrucibleTierKey, type CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import type { CrucibleAiGradeResult } from '@/lib/crucible/scoring-types'
import { extractResumeText } from '@/lib/resume/extract-text'
import { deriveNameFromResumeText } from '@/lib/crucible/leaderboard-name'
import { anonymize } from '@/lib/community/identity'
import type { CrucibleSource } from '@prisma/client'
import { validateUpload } from '@/lib/uploads/validate-upload'
import { BROWSER_MAX_UPLOAD_BYTES } from '@/lib/uploads/browser-limit'

// Session identity is the row's own id, held in a plain (non-httpOnly-only
// because we don't need JS access, but there's no reason to expose it
// either) cookie — deliberately NOT the onboarding anonymous-Supabase-auth-
// session pattern. That pattern creates a real auth.users + CandidateProfile
// row for every visitor; most Crucible visitors will never become
// NextChapter candidates, and this data is low-stakes (an in-progress
// teaser attempt), so a bearer-token-style session id is the right amount
// of weight. Real account creation only happens later, if someone actually
// converts via /noexperience/full or the main site.
const SESSION_COOKIE = 'crucible_session'

// Used when a candidate is rate-limited (checkCrucibleAiRateLimit): like a grader failure (see ai-grading.ts), the part
// is marked ungraded, left out of the score and graded again after the test. Its score is a placeholder that is never
// stored, and an ungraded part never unlocks a harder version.
const AI_GRADE_UNAVAILABLE: CrucibleAiGradeResult = {
  score: 0,
  feedback: UNGRADED_FEEDBACK,
  fallback: true,
  calls: 0,
  disagreement: null,
}

// What every AI-graded write adds to the row: the real calls made (the rate
// limiter sums these), a count of parts that could not be graded, and the
// part's name on ungradedTasks so it is graded again after the test. Also
// logs a fallback or a grader disagreement, so how often a part goes
// ungraded, and how much the grader wobbles, can be watched.
function gradeBookkeeping(
  session: { id: string; candidateId: string | null },
  activity: 'prompt' | 'dataset' | 'results' | 'fluency',
  grade: CrucibleAiGradeResult,
  extraCalls = 0
) {
  const distinctId = session.candidateId ?? session.id
  if (grade.fallback) captureServerEvent(distinctId, 'crucible_ai_grade_fallback', { sessionId: session.id, activity, rateLimited: grade.calls === 0 })
  if (grade.disagreement != null && grade.disagreement > GRADE_DISAGREEMENT_POINTS) {
    captureServerEvent(distinctId, 'crucible_ai_grade_disagreement', { sessionId: session.id, activity, gap: grade.disagreement, score: grade.score })
  }
  const calls = (grade.calls ?? 1) + extraCalls
  return {
    aiGradeCallCount: calls > 0 ? { increment: calls } : undefined,
    aiGradeFallbackCount: grade.fallback ? { increment: 1 } : undefined,
    ungradedTasks: grade.fallback ? { push: activity } : undefined,
  }
}

// The score to store for a grade: none when the part could not be graded.
const storedScore = (grade: CrucibleAiGradeResult): number | null => (grade.fallback ? null : grade.score)

// The weekly challenge's scenario is public (and answered) all week, so the
// main test never serves it while it is live.
function liveWeeklyScenarioIds(): string[] {
  return [weeklyChallenge().scenario.id]
}

// Scenarios the test must not serve now: this week's weekly challenge and any the library retired as leaked.
async function unservableScenarioIds(): Promise<string[]> {
  return [...liveWeeklyScenarioIds(), ...(await safeRetiredScenarioIds())]
}

function withClarity(current: unknown, key: 'prompt' | 'dataset' | 'results', grade: CrucibleAiGradeResult): object | undefined {
  if (grade.clarity == null) return undefined
  const base = current && typeof current === 'object' ? (current as Record<string, unknown>) : {}
  return { ...base, [key]: grade.clarity }
}

function nextTier(current: CrucibleTierKey): CrucibleTierKey | null {
  const i = CRUCIBLE_TIER_ORDER.indexOf(current)
  return i >= 0 && i < CRUCIBLE_TIER_ORDER.length - 1 ? CRUCIBLE_TIER_ORDER[i + 1] : null
}

async function getAuthedCandidate(): Promise<{ candidateId: string; email: string | null } | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || user.is_anonymous) return null
  const profile = await getOrCreateCandidateProfile(user.id)
  return { candidateId: profile.id, email: user.email ?? profile.email ?? null }
}

export type CrucibleStartResult = {
  sessionId: string
  variant: CrucibleVariantKey
  skipEmail: boolean
  skipResume: boolean
  // Only set when skipEmail is true (an authenticated candidate) — the
  // client never shows/collects an email in that case, so without this the
  // Reserve/Start-lesson buttons at the results screen have no email to
  // submit and silently no-op forever (submitInterest requires one).
  email: string | null
  qaScenarioId: string
  datasetTaskId: string | null
  // The tasks as the browser may see them (no answer keys or rubrics).
  view: CrucibleTaskView
}

export async function startCrucibleSession(
  source: CrucibleSource,
  jobIntent: CrucibleJobIntentKey,
  cohortCode?: string | null,
  industryPick?: string | null
): Promise<CrucibleStartResult> {
  // An industry track (Phase 4): its scenarios are served on the warm-up and standard levels.
  const industry = isCrucibleIndustry(industryPick) ? industryPick : null
  const variant = JOB_INTENT_TO_VARIANT[jobIntent]
  // A partner's invite link (?cohort=CODE): the attempt joins that group when the group is open.
  const cohort = cohortCode ? await findOpenCohort(cohortCode) : null
  const authed = source === 'NC_NEWGRAD' || source === 'NC_ASSESSMENT' ? await getAuthedCandidate() : null
  const ip = await getClientIp()
  const qaScenarioId = pickQaScenarioId(variant, 'EASY', await unservableScenarioIds(), industry)
  const datasetTaskId = pickDatasetTaskId()

  const session = await prisma.crucibleSession.create({
    data: {
      source,
      jobIntent,
      variant,
      candidateId: authed?.candidateId ?? null,
      email: authed?.email ?? null,
      ip,
      state: 'CHALLENGE',
      qaScenarioId,
      cohortId: cohort?.id ?? null,
      industry,
      datasetTaskId,
    },
  })

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7, path: '/', secure: process.env.NODE_ENV === 'production' })

  captureServerEvent(authed?.candidateId ?? session.id, 'crucible_test_start', { src: source, variant, jobIntent, qaScenarioId, cohortId: cohort?.id ?? null, industry, datasetTaskId })

  const view = buildTaskView({ variant, qaTier: 'EASY', qaScenarioId, promptTier: 'EASY', datasetTier: 'EASY', datasetTaskId })
  return { sessionId: session.id, variant, skipEmail: !!authed, skipResume: !!authed, email: authed?.email ?? null, qaScenarioId, datasetTaskId, view }
}

async function requireSession(sessionId: string) {
  const cookieStore = await cookies()
  const cookieSessionId = cookieStore.get(SESSION_COOKIE)?.value
  if (cookieSessionId !== sessionId) throw new Error('Session mismatch.')
  const session = await prisma.crucibleSession.findUnique({ where: { id: sessionId } })
  if (!session) throw new Error('Session not found.')
  return session
}

export async function captureCrucibleEmail(sessionId: string, email: string): Promise<void> {
  const session = await requireSession(sessionId)
  await prisma.crucibleSession.update({ where: { id: session.id }, data: { email } })
}

export type SubmitChallengeInput = {
  sessionId: string
  selectedOptionIds: string[]
  verdict: CrucibleVerdictValue
  // Optional one-line "why" — stored, never scored.
  reason?: string
  // What, if anything, would stop this shipping, in their own words, written before the checklist appeared. Scored.
  firstTake?: string
}

// Every "cleared a tier" outcome shares this shape — advanced:true means
// stay on this same activity and render `tier`'s content next; advanced:
// false means this activity is done (at `tier`, whether passed or not) and
// the flow should move to the next activity.
export type TierStepResult = {
  advanced: boolean
  tier: CrucibleTierKey
  // The grade, shown on the feedback screen right after the task (QA has
  // its own reveal and leaves these out).
  score?: number
  feedback?: string
  // The part could not be graded yet (left out of the score for now).
  ungraded?: boolean
  // What a strong answer does, sent only once this task is answered.
  strong?: string[]
  // The tasks as they stand now (the next tier's version when advanced).
  view?: CrucibleTaskView
}
// QA also says which scenario of the next tier to show, and the reveal of the one just answered.
export type QaStepResult = TierStepResult & { qaScenarioId: string | null; reveal: CrucibleQaReveal }

// QA judgment — the deterministic activity. Re-scored (cheaply) from these
// same stored inputs at submitCrucibleAiTools time using whichever tier
// they finalized on, rather than persisting an intermediate score here.
export async function submitCrucibleChallenge(input: SubmitChallengeInput): Promise<QaStepResult> {
  const session = await requireSession(input.sessionId)
  if (!session.variant) throw new Error('Session has no variant.')

  const content = getQaContent(session.variant, session.qaTier, session.qaScenarioId)
  // The first take, written before the checklist appeared: a cheap check of whether it named the real problem. It counts
  // toward the score, not toward unlocking the next tier (the checklist and verdict decide that, as before).
  const firstTake = input.firstTake?.trim().slice(0, 600) || null
  let firstTakeMatch: boolean | null = null
  let firstTakeCalls = 0
  if (firstTake != null) {
    const allowed = await checkCrucibleAiRateLimit(session.ip)
    if (allowed) {
      firstTakeMatch = await judgeCrucibleFirstTake(content, firstTake)
      firstTakeCalls = 1
    }
  }
  const qa = scoreQaSubmission(
    session.variant,
    session.qaTier,
    { selectedOptionIds: input.selectedOptionIds, verdict: input.verdict, firstTakeMatch },
    session.qaScenarioId
  )
  const passed = qaTierPassed(qa)
  const next = passed ? nextTier(session.qaTier) : null
  const nextScenarioId = next ? pickQaScenarioId(session.variant, next, await unservableScenarioIds(), session.industry) : session.qaScenarioId
  await recordScenarioAnswer({ scenarioId: session.qaScenarioId, sessionId: session.id, source: 'test', tier: session.qaTier, caughtDefect: qa.defectDetection === 'exact', passed })
  const reason = input.reason?.trim().slice(0, 500) || null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      selectedOptionIds: input.selectedOptionIds,
      verdict: input.verdict,
      qaReason: reason,
      qaFirstTake: firstTake,
      qaFirstTakeMatch: firstTakeMatch,
      aiGradeCallCount: firstTakeCalls ? { increment: firstTakeCalls } : undefined,
      qaTier: next ?? session.qaTier,
      qaScenarioId: nextScenarioId,
      state: next ? 'CHALLENGE' : 'PROMPT_TASK',
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_verdict', {
    verdict: input.verdict,
    flagCount: input.selectedOptionIds.length,
    tier: session.qaTier,
    qaScenarioId: session.qaScenarioId,
    industry: session.industry,
    gaveReason: !!reason,
    passed,
    clean: qa.clean,
    gaveFirstTake: firstTake != null,
    firstTakeMatch,
  })

  const reveal = qaReveal(content)
  const view = buildTaskView({ ...session, variant: session.variant, qaTier: next ?? session.qaTier, qaScenarioId: nextScenarioId })
  return next
    ? { advanced: true, tier: next, qaScenarioId: nextScenarioId, reveal, view }
    : { advanced: false, tier: session.qaTier, qaScenarioId: session.qaScenarioId, reveal, view }
}

export async function submitCruciblePromptTask(sessionId: string, promptText: string): Promise<TierStepResult> {
  const session = await requireSession(sessionId)
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCruciblePromptTask(session.promptTier, promptText) : AI_GRADE_UNAVAILABLE
  const passed = !grade.fallback && aiGradeTierPassed(grade.score)
  const next = passed ? nextTier(session.promptTier) : null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      promptSubmission: promptText,
      promptScore: storedScore(grade),
      promptFeedback: grade.feedback,
      promptTier: next ?? session.promptTier,
      state: next ? 'PROMPT_TASK' : 'DATASET_TASK',
      clarityScores: withClarity(session.clarityScores, 'prompt', grade),
      ...gradeBookkeeping(session, 'prompt', grade),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_prompt_task', {
    score: storedScore(grade),
    ungraded: !!grade.fallback,
    rateLimited: !allowed,
    tier: session.promptTier,
    passed,
  })

  const shown = {
    score: storedScore(grade) ?? undefined,
    feedback: grade.feedback,
    ungraded: !!grade.fallback,
    strong: strongAnswer.prompt(session.promptTier),
    view: next && session.variant ? buildTaskView({ ...session, variant: session.variant, promptTier: next }) : undefined,
  }
  return next ? { advanced: true, tier: next, ...shown } : { advanced: false, tier: session.promptTier, ...shown }
}

export async function submitCrucibleDatasetTask(sessionId: string, analysisText: string): Promise<TierStepResult> {
  const session = await requireSession(sessionId)
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCrucibleDatasetTask(session.datasetTier, analysisText, session.datasetTaskId) : AI_GRADE_UNAVAILABLE
  const passed = !grade.fallback && aiGradeTierPassed(grade.score)
  const next = passed ? nextTier(session.datasetTier) : null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      datasetSubmission: analysisText,
      datasetScore: storedScore(grade),
      datasetFeedback: grade.feedback,
      datasetTier: next ?? session.datasetTier,
      state: next ? 'DATASET_TASK' : 'RESULTS_TASK',
      clarityScores: withClarity(session.clarityScores, 'dataset', grade),
      ...gradeBookkeeping(session, 'dataset', grade),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_dataset_task', {
    score: storedScore(grade),
    ungraded: !!grade.fallback,
    rateLimited: !allowed,
    tier: session.datasetTier,
    datasetTaskId: session.datasetTaskId,
    passed,
  })

  const shown = {
    score: storedScore(grade) ?? undefined,
    feedback: grade.feedback,
    ungraded: !!grade.fallback,
    strong: strongAnswer.dataset(session.datasetTier, session.datasetTaskId),
    view: next && session.variant ? buildTaskView({ ...session, variant: session.variant, datasetTier: next }) : undefined,
  }
  return next ? { advanced: true, tier: next, ...shown } : { advanced: false, tier: session.datasetTier, ...shown }
}

// Grades the Read the Results answer and stores the score. The first writer wins: only a row whose score is still empty,
// and whose submission is still this text, is written, so a slow older run can never overwrite a newer answer.
async function gradeResultsSubmission(session: { id: string; ip: string | null; candidateId: string | null }, analysisText: string): Promise<boolean> {
  const started = Date.now()
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCrucibleResultsTask(analysisText) : AI_GRADE_UNAVAILABLE
  const current = await prisma.crucibleSession.findUnique({ where: { id: session.id }, select: { clarityScores: true } })
  const written = await prisma.crucibleSession.updateMany({
    where: { id: session.id, resultsScore: null, resultsSubmission: analysisText },
    data: {
      resultsScore: storedScore(grade),
      resultsFeedback: grade.feedback,
      clarityScores: withClarity(current?.clarityScores, 'results', grade),
      ...gradeBookkeeping(session, 'results', grade),
    },
  })
  if (written.count > 0) {
    captureServerEvent(session.candidateId ?? session.id, 'crucible_results_task', {
      score: storedScore(grade),
      ungraded: !!grade.fallback,
      rateLimited: !allowed,
      durationMs: Date.now() - started,
    })
  }
  return written.count > 0
}

// Read the Results — a fourth activity, single scenario (no difficulty
// ladder yet). AI-graded like prompt/dataset, but there's nothing to
// advance past, so this always finalizes in one submission. Because nothing
// the candidate sees next depends on the grade, it is graded after the
// response; the feedback only appears on the final result screen, and
// submitCrucibleAiTools waits for the grade before it scores (see there).
export async function submitCrucibleResultsTask(sessionId: string, analysisText: string): Promise<{ strong: string[] }> {
  const session = await requireSession(sessionId)

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      resultsSubmission: analysisText,
      resultsScore: null,
      resultsFeedback: null,
      state: 'FLUENCY_TASK',
    },
  })
  after(() => gradeResultsSubmission(session, analysisText).catch((error) => console.error('crucible results grading failed:', session.id, error)))
  return { strong: strongAnswer.results() }
}

// The final score reads the Results grade, so it must exist before scoring. It was started when the answer was submitted
// and is normally done long before the candidate finishes the next two activities; this waits a short while for it and
// otherwise grades it here, so a missing grade can never turn into a silent zero.
async function ensureResultsGraded(sessionId: string) {
  let session = await requireSession(sessionId)
  // Already graded, or tried and could not be graded (it is retried after scoring).
  const settled = (s: typeof session) => s.resultsScore !== null || s.ungradedTasks.includes('results')
  if (!session.resultsSubmission || settled(session)) return session
  for (let i = 0; i < 10 && !settled(session); i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    session = await requireSession(sessionId)
  }
  if (!settled(session) && session.resultsSubmission) {
    await gradeResultsSubmission(session, session.resultsSubmission).catch((error) => console.error('crucible results grading failed:', session.id, error))
    session = await requireSession(sessionId)
  }
  return session
}

// AI-fluency activity — the one activity in this flow that actually sends
// the candidate's own text to a live LLM and grades the REAL resulting
// response, rather than grading their text in isolation (see
// generateCrucibleFluencyResponse's comment in ai-grading.ts). Two real LLM
// calls per attempt (generate, then grade), so this checks the rate limit
// and increments aiGradeCallCount twice — a candidate rate-limited out gets
// a neutral fallback for both rather than a half-completed attempt.
export async function submitCrucibleFluencyTask(
  sessionId: string,
  followUpPrompt: string
): Promise<CrucibleAiGradeResult & { generatedResponse: string | null; strong: string[] }> {
  const session = await requireSession(sessionId)
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const generatedResponse = allowed ? await generateCrucibleFluencyResponse(followUpPrompt) : null
  // A failed generation still cost a call; a rate-limited one cost none.
  const grade: CrucibleAiGradeResult = generatedResponse
    ? await gradeCrucibleFluencyTask(generatedResponse)
    : { ...AI_GRADE_UNAVAILABLE, calls: allowed ? 1 : 0 }

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      fluencySubmission: followUpPrompt,
      fluencyResponse: generatedResponse,
      fluencyScore: storedScore(grade),
      fluencyFeedback: grade.feedback,
      state: 'TOOLS',
      ...gradeBookkeeping(session, 'fluency', grade, generatedResponse ? 1 : 0),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_fluency_task', {
    score: storedScore(grade),
    ungraded: !!grade.fallback,
    rateLimited: !allowed,
    generationFailed: allowed && !generatedResponse,
  })

  return { ...grade, generatedResponse, strong: strongAnswer.fluency() }
}

export type CrucibleResultSummary = {
  score: number
  band: string
  branch: 'PASS' | 'GROWTH'
  fixExplanation: string
  herringExplanation: string
  promptFeedback: string
  datasetFeedback: string
  resultsFeedback: string
  fluencyFeedback: string
  fluencyResponse: string | null
  tiersReached: { qa: CrucibleTierKey; prompt: CrucibleTierKey; dataset: CrucibleTierKey }
  // AI-graded parts not graded yet: left out of this score, graded again in the background.
  ungradedParts: number
  // The judging scenario had nothing to block (the right call was to ship).
  qaClean: boolean
  skills: CrucibleSkill[]
  // Proof page and follow-ups.
  variant: CrucibleVariantKey
  proofSlug: string | null
  proofPublished: boolean
  proofPublishedAt: string | null
  lessonCompleted: boolean
  weeklyOptIn: boolean
}

// Scored here, immediately once AI-tools disclosure lands — that's the
// last input the final score reads (resume, submitted or skipped
// afterward, is never part of scoring — see scoring.ts and its dedicated
// purity test). QA is recomputed here (cheap, deterministic) from the
// selections/verdict stored back in submitCrucibleChallenge, at whichever
// tier the candidate finalized on.
type CrucibleSkillClarity = { prompt?: number | null; dataset?: number | null; results?: number | null } | null
type ScorableSession = NonNullable<Awaited<ReturnType<typeof prisma.crucibleSession.findUnique>>>

// Scores a session from its stored inputs (pure apart from content lookup)
// and builds what the results screen shows. Used at scoring time and again
// when a candidate reloads the page after scoring.
function buildResultSummary(session: ScorableSession, aiTools: { tools: string[]; bestMove: string }, weeklyDone = 0) {
  if (!session.variant) throw new Error('Session has no variant.')
  const qa = scoreQaSubmission(
    session.variant,
    session.qaTier,
    { selectedOptionIds: (session.selectedOptionIds as string[] | null) ?? [], verdict: session.verdict ?? 'SHIP', firstTakeMatch: session.qaFirstTakeMatch },
    session.qaScenarioId
  )
  const tiersReached = { qa: session.qaTier, prompt: session.promptTier, dataset: session.datasetTier }
  // A part left ungraded is null here (out of the total). Before v6 a missing score counted as 0, which only happened on
  // an unfinished attempt; that stays 0 so an older stored score is still reproduced.
  const part = (task: CrucibleGradedTask, value: number | null) => (value == null && session.ungradedTasks.includes(task) ? null : (value ?? 0))
  const result = combineCrucibleScores(
    qa,
    part('prompt', session.promptScore),
    part('dataset', session.datasetScore),
    part('results', session.resultsScore),
    part('fluency', session.fluencyScore),
    aiTools,
    tiersReached
  )
  const content = getQaContent(session.variant, session.qaTier, session.qaScenarioId)
  const summary: CrucibleResultSummary = {
    score: result.score,
    band: result.band,
    branch: result.branch,
    fixExplanation: content.fixExplanation,
    herringExplanation: content.herringExplanation,
    promptFeedback: session.promptFeedback ?? '',
    datasetFeedback: session.datasetFeedback ?? '',
    resultsFeedback: session.resultsFeedback ?? '',
    fluencyFeedback: session.fluencyFeedback ?? '',
    fluencyResponse: session.fluencyResponse,
    tiersReached,
    ungradedParts: new Set(session.ungradedTasks).size,
    qaClean: qa.clean,
    skills: buildSkillProfile({
      qaTier: session.qaTier,
      qaCaughtDefect: qa.defectDetection === 'exact',
      qaOverblocked: qa.herringOutcome === 'overblocked',
      qaClean: qa.clean,
      qaFirstTakeMatch: session.qaFirstTakeMatch,
      qaReason: session.qaReason,
      resultsScore: session.resultsScore,
      promptScore: session.promptScore,
      promptTier: session.promptTier,
      datasetScore: session.datasetScore,
      datasetTier: session.datasetTier,
      fluencyScore: session.fluencyScore,
      aiTools,
      aiChatCount: session.aiChatCount,
      clarity: session.clarityScores as CrucibleSkillClarity,
      finishedAllTasks: session.fluencyScore != null,
      lessonCompleted: !!session.lessonCompletedAt,
      weeklyDone,
    }),
    variant: session.variant,
    proofSlug: session.proofSlug,
    proofPublished: !!session.proofPublishedAt,
    proofPublishedAt: session.proofPublishedAt?.toISOString() ?? null,
    lessonCompleted: !!session.lessonCompletedAt,
    weeklyOptIn: !!session.weeklyOptInAt && !session.weeklyOptOutAt,
  }
  return { result, summary }
}

// Scored here, immediately once AI-tools disclosure lands — that's the
// last input the final score reads (resume, submitted or skipped
// afterward, is never part of scoring — see scoring.ts and its dedicated
// purity test). QA is recomputed here (cheap, deterministic) from the
// selections/verdict stored back in submitCrucibleChallenge, at whichever
// tier and scenario the candidate finalized on.
export async function submitCrucibleAiTools(sessionId: string, tools: string[], bestMove: string): Promise<CrucibleResultSummary> {
  const session = await ensureResultsGraded(sessionId)
  const aiTools = { tools, bestMove }
  const { result, summary } = buildResultSummary(session, aiTools)

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      aiTools: aiTools as unknown as object,
      score: result.score,
      band: result.band,
      branch: result.branch,
      state: 'RESUME',
    },
  })

  captureServerEvent(session.candidateId ?? session.id, 'crucible_tools', { tools, used_ai: tools.length > 0 })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_scored', {
    score: result.score,
    band: result.band,
    branch: result.branch,
    defect_found: result.breakdown.defectDetection,
    herring_outcome: result.breakdown.herringOutcome,
    prompt_points: result.breakdown.promptPoints,
    dataset_points: result.breakdown.datasetPoints,
    results_points: result.breakdown.resultsPoints,
    fluency_points: result.breakdown.fluencyPoints,
    driver_bonus: result.breakdown.driverBonusEarned,
    qa_tier: summary.tiersReached.qa,
    prompt_tier: summary.tiersReached.prompt,
    dataset_tier: summary.tiersReached.dataset,
    qa_scenario_id: session.qaScenarioId,
    qa_clean: result.breakdown.defectDetection === 'exact' && summary.qaClean,
    first_take_points: result.breakdown.firstTakePoints,
    ungraded_parts: result.breakdown.ungraded,
  })

  // A part that could not be graded is graded again now, in the background; the candidate is emailed if the score changes.
  if (session.ungradedTasks.length > 0) after(() => regradeUngradedTasks(session.id).catch((error) => console.error('crucible regrade failed:', session.id, error)))

  return summary
}

// Grades the parts that could not be graded during the test, from the answers already stored, then re-scores the attempt.
// Runs once per finished attempt that had an ungraded part (rare), so at most four parts and eight grading calls. A part
// that fails again stays ungraded and out of the score.
async function regradeUngradedTasks(sessionId: string): Promise<void> {
  const session = await prisma.crucibleSession.findUnique({ where: { id: sessionId } })
  if (!session || !session.variant || session.score == null || session.ungradedTasks.length === 0) return
  const before = session.score
  const data: Record<string, unknown> = {}
  const stillUngraded: string[] = []
  const graded: CrucibleGradedTask[] = []
  let calls = 0
  for (const task of new Set(session.ungradedTasks) as Set<CrucibleGradedTask>) {
    let grade: CrucibleAiGradeResult | null = null
    let fluencyResponse: string | null = null
    if (task === 'prompt' && session.promptSubmission) grade = await gradeCruciblePromptTask(session.promptTier, session.promptSubmission)
    if (task === 'dataset' && session.datasetSubmission) grade = await gradeCrucibleDatasetTask(session.datasetTier, session.datasetSubmission, session.datasetTaskId)
    if (task === 'results' && session.resultsSubmission) grade = await gradeCrucibleResultsTask(session.resultsSubmission)
    if (task === 'fluency' && session.fluencySubmission) {
      fluencyResponse = session.fluencyResponse ?? (await generateCrucibleFluencyResponse(session.fluencySubmission))
      if (!session.fluencyResponse) calls += 1
      if (fluencyResponse) grade = await gradeCrucibleFluencyTask(fluencyResponse)
    }
    calls += grade?.calls ?? 0
    if (!grade || grade.fallback) {
      stillUngraded.push(task)
      continue
    }
    graded.push(task)
    data[`${task}Score`] = grade.score
    data[`${task}Feedback`] = grade.feedback
    if (task === 'fluency') data.fluencyResponse = fluencyResponse
  }
  if (graded.length === 0) {
    if (calls) await prisma.crucibleSession.update({ where: { id: session.id }, data: { aiGradeCallCount: { increment: calls } } })
    captureServerEvent(session.candidateId ?? session.id, 'crucible_ungraded_regraded', { sessionId: session.id, graded: [], stillUngraded })
    return
  }
  const updated = await prisma.crucibleSession.update({
    where: { id: session.id },
    data: { ...data, ungradedTasks: stillUngraded, aiGradeCallCount: calls ? { increment: calls } : undefined },
  })
  const aiTools = (updated.aiTools as { tools: string[]; bestMove: string } | null) ?? { tools: [], bestMove: '' }
  const { result } = buildResultSummary(updated, aiTools)
  await prisma.crucibleSession.update({ where: { id: session.id }, data: { score: result.score, band: result.band, branch: result.branch } })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_ungraded_regraded', {
    sessionId: session.id,
    graded,
    stillUngraded,
    scoreBefore: before,
    scoreAfter: result.score,
  })
  if (result.score !== before && updated.email) {
    const words: Record<CrucibleGradedTask, string> = { prompt: 'your prompt', dataset: 'your data analysis', results: 'your read of the results', fluency: 'your follow-up' }
    const sent = await sendCrucibleScoreUpdatedEmail(updated.email, {
      score: result.score,
      previousScore: before,
      partsGraded: graded.map((t) => words[t]),
      resultsUrl: updated.proofPublishedAt && updated.proofSlug ? proofUrl(updated.proofSlug) : 'https://launchyournextchapter.com/noexperience/test',
    })
    if (sent.sent) captureServerEvent(session.candidateId ?? session.id, 'crucible_score_update_emailed', { sessionId: session.id, scoreBefore: before, scoreAfter: result.score })
  }
}

// ── Pick up where you left off ──
// The session id lives in a 7-day httpOnly cookie, so a reload (or coming
// back later in the same browser) can continue the attempt instead of
// starting over. Read by the /noexperience/test page on the server.
export type CrucibleResumeState = {
  sessionId: string
  variant: CrucibleVariantKey
  jobIntent: CrucibleJobIntentKey | null
  state: 'CHALLENGE' | 'PROMPT_TASK' | 'DATASET_TASK' | 'RESULTS_TASK' | 'FLUENCY_TASK' | 'TOOLS' | 'RESUME' | 'SCORED'
  qaTier: CrucibleTierKey
  qaScenarioId: string | null
  promptTier: CrucibleTierKey
  datasetTier: CrucibleTierKey
  datasetTaskId: string | null
  hasEmail: boolean
  email: string | null
  // A new attempt nothing has been answered on yet (e.g. a retry from the
  // lesson): opens on the intro, not "welcome back".
  fresh: boolean
  // Set once scored (state RESUME): what the results screen needs.
  result: CrucibleResultSummary | null
  view: CrucibleTaskView
}

export async function getCrucibleResumeState(): Promise<CrucibleResumeState | null> {
  const cookieStore = await cookies()
  const id = cookieStore.get(SESSION_COOKIE)?.value
  if (!id) return null
  const session = await prisma.crucibleSession.findUnique({ where: { id } })
  if (!session || !session.variant) return null
  if (session.state === 'STARTED') return null
  const result =
    session.state === 'RESUME' || session.state === 'SCORED'
      ? buildResultSummary(
          session,
          (session.aiTools as { tools: string[]; bestMove: string } | null) ?? { tools: [], bestMove: '' },
          await countWeeklyDone(session)
        ).summary
      : null
  return {
    sessionId: session.id,
    variant: session.variant,
    jobIntent: session.jobIntent,
    state: session.state,
    qaTier: session.qaTier,
    qaScenarioId: session.qaScenarioId,
    promptTier: session.promptTier,
    datasetTier: session.datasetTier,
    datasetTaskId: session.datasetTaskId,
    hasEmail: !!session.email,
    email: session.email,
    fresh: session.state === 'CHALLENGE' && session.selectedOptionIds == null && session.qaTier === 'EASY',
    result,
    view: buildTaskView({ ...session, variant: session.variant }),
  }
}

// Weekly challenges answered by this person: every session with the same
// email (a retry is a new session), or just this one without an email.
async function countWeeklyDone(session: { id: string; email: string | null }): Promise<number> {
  return prisma.crucibleWeeklyAttempt.count({
    where: session.email ? { session: { email: session.email } } : { sessionId: session.id },
  })
}

// "Start over" from a resumed attempt: forgets the cookie so the next
// start creates a fresh session. The old row is left as it is.
export async function forgetCrucibleSession(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}

export interface CrucibleShareDetails {
  // Yes to employers seeing the answers and AI conversation, not just the resume.
  shareWork: boolean
  city?: string
  state?: string
  gradYear?: number | null
  availability?: string
}

export async function submitCrucibleResume(
  sessionId: string,
  file: File | null,
  shareConsent: boolean,
  details?: CrucibleShareDetails
): Promise<void> {
  const session = await requireSession(sessionId)

  let filePath: string | null = null
  let fileName: string | null = null
  let fileType: 'pdf' | 'docx' = 'pdf'
  if (file && file.size > 0) {
    // Unauthenticated session upload: size, type and bytes are checked before
    // anything is stored or handed to the PDF/DOCX parsers.
    const check = await validateUpload(file, 'resume', BROWSER_MAX_UPLOAD_BYTES)
    if (check.ok) {
      fileType = check.ext === 'docx' ? 'docx' : 'pdf'
      const path = `leads/${crypto.randomUUID()}.${check.ext}`
      const admin = createAdminClient()
      const { error } = await admin.storage.from('crucible-resumes').upload(path, file, { contentType: check.contentType })
      if (!error) {
        filePath = path
        fileName = file.name
      }
    }
  }

  // Consent can never be true without a real file on this row — matches
  // the employer directory's gate exactly (branch=PASS AND resumeFilePath
  // NOT NULL AND resumeShareConsent=true).
  const resumeShareConsent = !!filePath && shareConsent

  // Auto-entry leaderboard display name — derived from the resume itself
  // (zero-cost heuristic, no LLM call — see deriveNameFromResumeText) when
  // one was uploaded, so the candidate is never asked in this branch.
  // Extraction failing/finding nothing name-shaped still counts as
  // "decided" (anonymous) for this session — the explicit name prompt is
  // reserved for candidates who skipped uploading a resume at all (see
  // setCrucibleLeaderboardName below).
  let leaderboardDisplayName: string | null = null
  if (file && filePath) {
    const { text } = await extractResumeText(file, fileType)
    const name = text ? deriveNameFromResumeText(text) : null
    leaderboardDisplayName = name ? anonymize(name.firstName, name.lastName) : null
  }

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      resumeFilePath: filePath,
      resumeFileName: fileName,
      resumeShareConsent,
      resumeShareConsentAt: resumeShareConsent ? new Date() : null,
      workShareConsentAt: resumeShareConsent && details?.shareWork ? new Date() : null,
      ...(resumeShareConsent ? cleanShareDetails(details) : {}),
      ...(filePath ? { leaderboardDisplayName, leaderboardNameDecidedAt: new Date() } : {}),
      state: 'SCORED',
      completedAt: new Date(),
    },
  })

  captureServerEvent(session.candidateId ?? session.id, 'crucible_resume', {
    uploaded: !!filePath,
    shareConsent: resumeShareConsent,
    shareWork: resumeShareConsent && !!details?.shareWork,
    gaveLocation: resumeShareConsent && !!details?.state,
    gaveGradYear: resumeShareConsent && !!details?.gradYear,
    availability: resumeShareConsent ? (details?.availability ?? null) : null,
  })
}

// Only well-formed values are stored: a state code from the list, a
// graduation year in range, one of the availability choices.
function cleanShareDetails(d?: CrucibleShareDetails) {
  if (!d) return {}
  const city = d.city?.trim().slice(0, 80) || null
  const state = d.state && isValidStateCode(d.state) ? d.state : null
  const gradYear = d.gradYear && isValidGradYear(d.gradYear) ? d.gradYear : null
  const availability = d.availability && isValidAvailability(d.availability) ? d.availability : null
  return { locationCity: city, locationState: state, gradYear, availability }
}

// Leaderboard display name for a candidate who skipped uploading a resume
// (see submitCrucibleResume above for the resume-derived path). A blank
// name is a real, explicit choice to stay anonymous, not "not answered
// yet" — leaderboardNameDecidedAt is what actually distinguishes the two,
// since a null display name alone can't.
export async function setCrucibleLeaderboardName(sessionId: string, rawName: string): Promise<void> {
  const session = await requireSession(sessionId)
  const trimmed = rawName.trim()
  const words = trimmed.split(/\s+/).filter(Boolean)
  const leaderboardDisplayName = words.length > 0 ? anonymize(words[0], words.length > 1 ? words[words.length - 1] : null) : null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: { leaderboardDisplayName, leaderboardNameDecidedAt: new Date() },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_leaderboard_name_set', { anonymous: !leaderboardDisplayName })
}

export async function logCrucibleInterest(sessionId: string, kind: 'FULL' | 'LESSON', email: string): Promise<void> {
  const session = await requireSession(sessionId)
  await prisma.crucibleInterest.create({ data: { sessionId: session.id, kind, email } })
  if (!session.email) {
    await prisma.crucibleSession.update({ where: { id: session.id }, data: { email } })
  }
  captureServerEvent(session.candidateId ?? session.id, 'crucible_interest', { kind })
}

// /noexperience/full and /noexperience/lesson are also reachable directly (e.g. the
// NC Skills/Assessment section's "Take the lesson" button per build spec
// §2, which never routes through /noexperience/test first) — this covers
// interest capture with no prior CrucibleSession on file, using whatever
// session cookie already exists if there is one, or creating a minimal
// session on the spot otherwise. CrucibleInterest always has a real session
// FK either way, matching the schema.
export async function logCrucibleInterestStandalone(kind: 'FULL' | 'LESSON', email: string, source: CrucibleSource): Promise<void> {
  const cookieStore = await cookies()
  const existingSessionId = cookieStore.get(SESSION_COOKIE)?.value
  let session = existingSessionId ? await prisma.crucibleSession.findUnique({ where: { id: existingSessionId } }) : null

  if (!session) {
    const authed = source === 'NC_NEWGRAD' || source === 'NC_ASSESSMENT' ? await getAuthedCandidate() : null
    session = await prisma.crucibleSession.create({
      data: { source, candidateId: authed?.candidateId ?? null, email: authed?.email ?? email },
    })
    cookieStore.set(SESSION_COOKIE, session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7, path: '/', secure: process.env.NODE_ENV === 'production' })
  }

  await prisma.crucibleInterest.create({ data: { sessionId: session.id, kind, email } })
  if (!session.email) {
    await prisma.crucibleSession.update({ where: { id: session.id }, data: { email } })
  }
  captureServerEvent(session.candidateId ?? session.id, 'crucible_interest', { kind })
}

export type CrucibleRetryResult = { sessionId: string; variant: CrucibleVariantKey }

const RETRY_WAIT_MS = 24 * 60 * 60 * 1000

// A retry stays on the same track and serves an unseen scenario from the
// pool (see CRUCIBLE_QA_POOL). Gated to 24h
// after the original attempt completed (build spec §3/§5, "retry with a
// fresh variant after 24h") — enforced here, server-side, regardless of
// what any UI shows, since a client-side-only gate is trivially bypassable.
export async function retryCrucibleChallenge(previousSessionId: string): Promise<CrucibleRetryResult> {
  const previous = await requireSession(previousSessionId)
  // Finishing the lesson unlocks a retry right away.
  const lessonUnlocked = !!previous.lessonCompletedAt
  if (!lessonUnlocked && previous.completedAt && Date.now() - previous.completedAt.getTime() < RETRY_WAIT_MS) {
    throw new Error('You can retry with a new challenge 24 hours after your last attempt.')
  }
  // Same track, a scenario they have not seen (the pool has several per
  // tier). Before the pool, a retry had to switch discipline to show new
  // content.
  const nextVariant: CrucibleVariantKey = previous.variant ?? 'BUSINESS'
  const qaScenarioId = pickQaScenarioId(nextVariant, 'EASY', [...(previous.qaScenarioId ? [previous.qaScenarioId] : []), ...(await unservableScenarioIds())], previous.industry)
  const ip = await getClientIp()

  const session = await prisma.crucibleSession.create({
    data: {
      source: previous.source,
      jobIntent: previous.jobIntent,
      variant: nextVariant,
      candidateId: previous.candidateId,
      email: previous.email,
      ip,
      state: 'CHALLENGE',
      qaScenarioId,
      retryOfId: previous.id,
      cohortId: previous.cohortId,
      industry: previous.industry,
      datasetTaskId: pickDatasetTaskId(),
    },
  })

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7, path: '/', secure: process.env.NODE_ENV === 'production' })

  captureServerEvent(session.candidateId ?? session.id, 'crucible_retry', { previousSessionId, variant: nextVariant, cohortId: previous.cohortId })

  return { sessionId: session.id, variant: nextVariant }
}

// "I got a job": the participant's own report, for the partner group's results (and our own outcome counts). Idempotent.
export async function reportCrucibleEmployed(sessionId: string): Promise<{ ok: true }> {
  const session = await requireSession(sessionId)
  if (!session.employedReportedAt) {
    await prisma.crucibleSession.update({ where: { id: session.id }, data: { employedReportedAt: new Date() } })
    captureServerEvent(session.candidateId ?? session.id, 'crucible_employment_reported', { sessionId: session.id, via: 'results', cohortId: session.cohortId })
  }
  return { ok: true }
}

// ── Built-in AI workspace ──

const WORKSPACE_MAX_USER_MESSAGES_PER_IP_PER_DAY = 80

export type CrucibleAiChatMessage = { role: 'user' | 'assistant'; content: string }

export async function listCrucibleAiMessages(sessionId: string, task: CrucibleWorkspaceTask): Promise<CrucibleAiChatMessage[]> {
  const session = await requireSession(sessionId)
  const rows = await prisma.crucibleAiMessage.findMany({
    where: { sessionId: session.id, task },
    orderBy: { createdAt: 'asc' },
    select: { role: true, content: true },
    take: WORKSPACE_MAX_USER_MESSAGES_PER_TASK * 2,
  })
  return rows.map((r) => ({ role: r.role === 'assistant' ? 'assistant' : 'user', content: r.content }))
}

export type CrucibleAiSendResult =
  | { ok: true; reply: string; remaining: number }
  | { ok: false; reason: 'limit' | 'busy' | 'failed'; message: string; remaining: number }

export async function sendCrucibleAiMessage(sessionId: string, task: CrucibleWorkspaceTask, text: string): Promise<CrucibleAiSendResult> {
  const session = await requireSession(sessionId)
  const content = text.trim().slice(0, WORKSPACE_MAX_MESSAGE_CHARS)
  const history = await listCrucibleAiMessages(sessionId, task)
  const used = history.filter((m) => m.role === 'user').length
  if (!content) return { ok: false, reason: 'failed', message: 'Type a message first.', remaining: WORKSPACE_MAX_USER_MESSAGES_PER_TASK - used }
  if (used >= WORKSPACE_MAX_USER_MESSAGES_PER_TASK) {
    return { ok: false, reason: 'limit', message: `That's the ${WORKSPACE_MAX_USER_MESSAGES_PER_TASK}-message limit for this task. You can still use any other AI.`, remaining: 0 }
  }
  if (session.ip) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const agg = await prisma.crucibleSession.aggregate({ where: { ip: session.ip, startedAt: { gte: since } }, _sum: { aiChatCount: true } })
    if ((agg._sum.aiChatCount ?? 0) >= WORKSPACE_MAX_USER_MESSAGES_PER_IP_PER_DAY) {
      return { ok: false, reason: 'busy', message: 'The built-in AI is at its daily limit from this network. You can still use any other AI.', remaining: WORKSPACE_MAX_USER_MESSAGES_PER_TASK - used }
    }
  }
  const tier = task === 'prompt' ? session.promptTier : task === 'dataset' ? session.datasetTier : 'EASY'
  const reply = await generateCrucibleWorkspaceReply(task, tier, [...history, { role: 'user', content }], session.datasetTaskId)
  if (!reply) return { ok: false, reason: 'failed', message: "The AI didn't answer. Try again in a moment.", remaining: WORKSPACE_MAX_USER_MESSAGES_PER_TASK - used }

  await prisma.$transaction([
    prisma.crucibleAiMessage.create({ data: { sessionId: session.id, task, role: 'user', content } }),
    prisma.crucibleAiMessage.create({ data: { sessionId: session.id, task, role: 'assistant', content: reply } }),
    prisma.crucibleSession.update({ where: { id: session.id }, data: { aiChatCount: { increment: 1 } } }),
  ])
  captureServerEvent(session.candidateId ?? session.id, 'crucible_ai_workspace_message', { sessionId: session.id, task, tier, turn: used + 1 })
  return { ok: true, reply, remaining: WORKSPACE_MAX_USER_MESSAGES_PER_TASK - used - 1 }
}

// ── Proof page ──


export async function publishCrucibleProof(sessionId: string): Promise<{ slug: string; url: string; publishedAt: string }> {
  const session = await requireSession(sessionId)
  if (session.score == null) throw new Error('Finish the challenge first.')
  const slug = session.proofSlug ?? randomBytes(6).toString('base64url')
  const publishedAt = new Date()
  await prisma.crucibleSession.update({ where: { id: session.id }, data: { proofSlug: slug, proofPublishedAt: publishedAt } })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_proof_published', { sessionId: session.id, branch: session.branch, score: session.score })
  return { slug, url: proofUrl(slug), publishedAt: publishedAt.toISOString() }
}

export async function unpublishCrucibleProof(sessionId: string): Promise<void> {
  const session = await requireSession(sessionId)
  await prisma.crucibleSession.update({ where: { id: session.id }, data: { proofPublishedAt: null } })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_proof_unpublished', { sessionId: session.id })
}

// True when the visitor's own session cookie owns this proof page.
export async function isCrucibleProofOwner(proofSessionId: string): Promise<boolean> {
  const cookieStore = await cookies()
  return cookieStore.get(SESSION_COOKIE)?.value === proofSessionId
}

// ── Weekly challenge ──

export async function setCrucibleWeeklyOptIn(sessionId: string, optIn: boolean): Promise<void> {
  const session = await requireSession(sessionId)
  if (!session.email) throw new Error('No email on this attempt.')
  // The choice applies to the person (every attempt with this email), so a
  // later opt-in undoes an earlier opt-out and the reverse.
  if (optIn) {
    await prisma.$transaction([
      prisma.crucibleSession.update({ where: { id: session.id }, data: { weeklyOptInAt: new Date() } }),
      prisma.crucibleSession.updateMany({ where: { email: session.email }, data: { weeklyOptOutAt: null } }),
    ])
  } else {
    await prisma.crucibleSession.updateMany({ where: { email: session.email }, data: { weeklyOptOutAt: new Date() } })
  }
  captureServerEvent(session.candidateId ?? session.id, optIn ? 'crucible_weekly_opted_in' : 'crucible_weekly_opted_out', { sessionId: session.id })
}

export type CrucibleWeeklyResult = {
  caughtDefect: boolean
  passed: boolean
  defectOptionId: string
  herringOptionId: string
  fixExplanation: string
  herringExplanation: string
  // Share of this week's answers that caught it (including this one).
  caughtShare: number
  answers: number
  streak: number
}

export async function submitCrucibleWeekly(input: { selectedOptionIds: string[]; verdict: CrucibleVerdictValue; reason?: string }): Promise<CrucibleWeeklyResult> {
  const cookieStore = await cookies()
  const id = cookieStore.get(SESSION_COOKIE)?.value
  if (!id) throw new Error('Take the challenge first.')
  const session = await requireSession(id)
  const week = weeklyChallenge()
  const qa = scoreQaSubmission(week.variant, week.scenario.tier, { selectedOptionIds: input.selectedOptionIds, verdict: input.verdict }, week.scenario.id)
  const caughtDefect = qa.defectDetection === 'exact'
  const passed = qaTierPassed(qa)
  const reason = input.reason?.trim().slice(0, 500) || null
  const already = await prisma.crucibleWeeklyAttempt.findUnique({ where: { sessionId_weekKey: { sessionId: session.id, weekKey: week.weekKey } }, select: { id: true } })
  if (!already) await recordScenarioAnswer({ scenarioId: week.scenario.id, sessionId: session.id, source: 'weekly', tier: week.scenario.tier, caughtDefect, passed })
  await prisma.crucibleWeeklyAttempt.upsert({
    where: { sessionId_weekKey: { sessionId: session.id, weekKey: week.weekKey } },
    create: { sessionId: session.id, weekKey: week.weekKey, scenarioId: week.scenario.id, selectedOptionIds: input.selectedOptionIds, verdict: input.verdict, reason, caughtDefect, passed },
    update: {},
  })
  const [answers, caught, streak] = await Promise.all([
    prisma.crucibleWeeklyAttempt.count({ where: { weekKey: week.weekKey } }),
    prisma.crucibleWeeklyAttempt.count({ where: { weekKey: week.weekKey, caughtDefect: true } }),
    countWeeklyDone(session),
  ])
  captureServerEvent(session.candidateId ?? session.id, 'crucible_weekly_answered', { sessionId: session.id, weekKey: week.weekKey, scenarioId: week.scenario.id, caughtDefect, passed })
  const c = week.scenario.content
  return {
    caughtDefect,
    passed,
    defectOptionId: c.checklistOptions.find((o) => o.isDefect)!.id,
    herringOptionId: c.checklistOptions.find((o) => o.isHerring)!.id,
    fixExplanation: c.fixExplanation,
    herringExplanation: c.herringExplanation,
    caughtShare: answers ? Math.round((caught / answers) * 100) : 0,
    answers,
    streak,
  }
}

// ── Lesson ──

export async function markCrucibleLessonStep(sessionId: string, step: string): Promise<void> {
  const session = await requireSession(sessionId)
  if (!session.lessonStartedAt) await prisma.crucibleSession.update({ where: { id: session.id }, data: { lessonStartedAt: new Date() } })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_lesson_step', { sessionId: session.id, step, branch: session.branch })
}

export async function completeCrucibleLesson(sessionId: string): Promise<void> {
  const session = await requireSession(sessionId)
  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: { lessonCompletedAt: session.lessonCompletedAt ?? new Date(), lessonStartedAt: session.lessonStartedAt ?? new Date() },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_lesson_completed', { sessionId: session.id, branch: session.branch, score: session.score })
}

export type CrucibleWeeklyState = {
  weekKey: string
  hasSession: boolean
  canOptIn: boolean
  optedIn: boolean
  scenario: {
    id: string
    scenarioTitle: string
    brief: string
    lines: { line: number; text: string }[]
    visualMockup: string | null
    checklistPrompt: string
    // Labels only: which option is the real problem stays on the server
    // until the candidate answers.
    options: { id: string; label: string }[]
  }
  answered: (CrucibleWeeklyResult & { picked: string[]; verdict: CrucibleVerdictValue }) | null
}

export async function getCrucibleWeeklyState(): Promise<CrucibleWeeklyState> {
  const week = weeklyChallenge()
  const c = week.scenario.content
  const cookieStore = await cookies()
  const id = cookieStore.get(SESSION_COOKIE)?.value
  const session = id
    ? await prisma.crucibleSession.findUnique({ where: { id }, select: { id: true, email: true, weeklyOptInAt: true, weeklyOptOutAt: true } })
    : null
  const attempt = session
    ? await prisma.crucibleWeeklyAttempt.findUnique({ where: { sessionId_weekKey: { sessionId: session.id, weekKey: week.weekKey } } })
    : null
  let answered: CrucibleWeeklyState['answered'] = null
  if (session && attempt) {
    const [answers, caught, streak] = await Promise.all([
      prisma.crucibleWeeklyAttempt.count({ where: { weekKey: week.weekKey } }),
      prisma.crucibleWeeklyAttempt.count({ where: { weekKey: week.weekKey, caughtDefect: true } }),
      countWeeklyDone(session),
    ])
    answered = {
      caughtDefect: attempt.caughtDefect,
      passed: attempt.passed,
      defectOptionId: c.checklistOptions.find((o) => o.isDefect)!.id,
      herringOptionId: c.checklistOptions.find((o) => o.isHerring)!.id,
      fixExplanation: c.fixExplanation,
      herringExplanation: c.herringExplanation,
      caughtShare: answers ? Math.round((caught / answers) * 100) : 0,
      answers,
      streak,
      picked: (attempt.selectedOptionIds as string[]) ?? [],
      verdict: attempt.verdict,
    }
  }
  return {
    weekKey: week.weekKey,
    hasSession: !!session,
    canOptIn: !!session?.email,
    optedIn: !!session?.weeklyOptInAt && !session.weeklyOptOutAt,
    scenario: {
      id: week.scenario.id,
      scenarioTitle: c.scenarioTitle,
      brief: c.brief,
      lines: c.lines,
      visualMockup: c.visualMockup ?? null,
      checklistPrompt: c.checklistPrompt,
      options: c.checklistOptions.map((o) => ({ id: o.id, label: o.label })),
    },
    answered,
  }
}

// Weekly opt-in from the weekly page (the visitor's own cookie session).
export async function setCrucibleWeeklyOptInFromCookie(optIn: boolean): Promise<void> {
  const cookieStore = await cookies()
  const id = cookieStore.get(SESSION_COOKIE)?.value
  if (!id) throw new Error('Take the challenge first.')
  await setCrucibleWeeklyOptIn(id, optIn)
}
