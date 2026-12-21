'use server'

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
} from '@/lib/crucible/ai-grading'
import { checkCrucibleAiRateLimit } from '@/lib/crucible/rate-limit'
import { GRADE_DISAGREEMENT_POINTS } from '@/lib/crucible/ai-grading'
import { JOB_INTENT_TO_VARIANT, getQaContent, pickQaScenarioId, type CrucibleJobIntentKey, type CrucibleVariantKey } from '@/lib/crucible/variants'
import { CRUCIBLE_TIER_ORDER, type CrucibleTierKey, type CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import type { CrucibleAiGradeResult } from '@/lib/crucible/scoring-types'
import { extractResumeText } from '@/lib/resume/extract-text'
import { deriveNameFromResumeText } from '@/lib/crucible/leaderboard-name'
import { anonymize } from '@/lib/community/identity'
import type { CrucibleSource } from '@prisma/client'
import { validateUpload } from '@/lib/uploads/validate-upload'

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

// A neutral, non-punitive fallback for the two AI-graded activities — used
// both when the AI call itself fails (see ai-grading.ts) and when a
// candidate is rate-limited (checkCrucibleAiRateLimit). Either way, a
// system-side limit shouldn't cost a real candidate a low score. Scored
// just below the pass threshold on purpose — a system failure shouldn't
// silently unlock harder content the candidate never actually earned.
const AI_GRADE_UNAVAILABLE: CrucibleAiGradeResult = {
  score: 50,
  feedback: "We're at capacity for automatic scoring right now — this didn't count against you.",
  fallback: true,
  calls: 0,
  disagreement: null,
}

// What every AI-graded write adds to the row: the real calls made (the rate
// limiter sums these) and a count of parts that fell back to the neutral 50.
// Also logs a fallback or a grader disagreement, so how often a score is
// partly estimated, and how much the grader wobbles, can be watched.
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
  }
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
}

export async function startCrucibleSession(source: CrucibleSource, jobIntent: CrucibleJobIntentKey): Promise<CrucibleStartResult> {
  const variant = JOB_INTENT_TO_VARIANT[jobIntent]
  const authed = source === 'NC_NEWGRAD' || source === 'NC_ASSESSMENT' ? await getAuthedCandidate() : null
  const ip = await getClientIp()
  const qaScenarioId = pickQaScenarioId(variant, 'EASY')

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
    },
  })

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7, path: '/', secure: process.env.NODE_ENV === 'production' })

  captureServerEvent(authed?.candidateId ?? session.id, 'crucible_test_start', { src: source, variant, jobIntent, qaScenarioId })

  return { sessionId: session.id, variant, skipEmail: !!authed, skipResume: !!authed, email: authed?.email ?? null, qaScenarioId }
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
}

// Every "cleared a tier" outcome shares this shape — advanced:true means
// stay on this same activity and render `tier`'s content next; advanced:
// false means this activity is done (at `tier`, whether passed or not) and
// the flow should move to the next activity.
export type TierStepResult = { advanced: boolean; tier: CrucibleTierKey }
// QA also says which scenario of the next tier to show.
export type QaStepResult = TierStepResult & { qaScenarioId: string | null }

// QA judgment — the deterministic activity. Re-scored (cheaply) from these
// same stored inputs at submitCrucibleAiTools time using whichever tier
// they finalized on, rather than persisting an intermediate score here.
export async function submitCrucibleChallenge(input: SubmitChallengeInput): Promise<QaStepResult> {
  const session = await requireSession(input.sessionId)
  if (!session.variant) throw new Error('Session has no variant.')

  const qa = scoreQaSubmission(
    session.variant,
    session.qaTier,
    { selectedOptionIds: input.selectedOptionIds, verdict: input.verdict },
    session.qaScenarioId
  )
  const passed = qaTierPassed(qa)
  const next = passed ? nextTier(session.qaTier) : null
  const nextScenarioId = next ? pickQaScenarioId(session.variant, next) : session.qaScenarioId
  const reason = input.reason?.trim().slice(0, 500) || null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      selectedOptionIds: input.selectedOptionIds,
      verdict: input.verdict,
      qaReason: reason,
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
    gaveReason: !!reason,
    passed,
  })

  return next ? { advanced: true, tier: next, qaScenarioId: nextScenarioId } : { advanced: false, tier: session.qaTier, qaScenarioId: session.qaScenarioId }
}

export async function submitCruciblePromptTask(sessionId: string, promptText: string): Promise<TierStepResult> {
  const session = await requireSession(sessionId)
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCruciblePromptTask(session.promptTier, promptText) : AI_GRADE_UNAVAILABLE
  const passed = aiGradeTierPassed(grade.score)
  const next = passed ? nextTier(session.promptTier) : null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      promptSubmission: promptText,
      promptScore: grade.score,
      promptFeedback: grade.feedback,
      promptTier: next ?? session.promptTier,
      state: next ? 'PROMPT_TASK' : 'DATASET_TASK',
      ...gradeBookkeeping(session, 'prompt', grade),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_prompt_task', {
    score: grade.score,
    rateLimited: !allowed,
    tier: session.promptTier,
    passed,
  })

  return next ? { advanced: true, tier: next } : { advanced: false, tier: session.promptTier }
}

export async function submitCrucibleDatasetTask(sessionId: string, analysisText: string): Promise<TierStepResult> {
  const session = await requireSession(sessionId)
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCrucibleDatasetTask(session.datasetTier, analysisText) : AI_GRADE_UNAVAILABLE
  const passed = aiGradeTierPassed(grade.score)
  const next = passed ? nextTier(session.datasetTier) : null

  await prisma.crucibleSession.update({
    where: { id: session.id },
    data: {
      datasetSubmission: analysisText,
      datasetScore: grade.score,
      datasetFeedback: grade.feedback,
      datasetTier: next ?? session.datasetTier,
      state: next ? 'DATASET_TASK' : 'RESULTS_TASK',
      ...gradeBookkeeping(session, 'dataset', grade),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_dataset_task', {
    score: grade.score,
    rateLimited: !allowed,
    tier: session.datasetTier,
    passed,
  })

  return next ? { advanced: true, tier: next } : { advanced: false, tier: session.datasetTier }
}

// Grades the Read the Results answer and stores the score. The first writer wins: only a row whose score is still empty,
// and whose submission is still this text, is written, so a slow older run can never overwrite a newer answer.
async function gradeResultsSubmission(session: { id: string; ip: string | null; candidateId: string | null }, analysisText: string): Promise<boolean> {
  const started = Date.now()
  const allowed = await checkCrucibleAiRateLimit(session.ip)
  const grade = allowed ? await gradeCrucibleResultsTask(analysisText) : AI_GRADE_UNAVAILABLE
  const written = await prisma.crucibleSession.updateMany({
    where: { id: session.id, resultsScore: null, resultsSubmission: analysisText },
    data: {
      resultsScore: grade.score,
      resultsFeedback: grade.feedback,
      ...gradeBookkeeping(session, 'results', grade),
    },
  })
  if (written.count > 0) {
    captureServerEvent(session.candidateId ?? session.id, 'crucible_results_task', {
      score: grade.score,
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
export async function submitCrucibleResultsTask(sessionId: string, analysisText: string): Promise<void> {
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
}

// The final score reads the Results grade, so it must exist before scoring. It was started when the answer was submitted
// and is normally done long before the candidate finishes the next two activities; this waits a short while for it and
// otherwise grades it here, so a missing grade can never turn into a silent zero.
async function ensureResultsGraded(sessionId: string) {
  let session = await requireSession(sessionId)
  if (!session.resultsSubmission || session.resultsScore !== null) return session
  for (let i = 0; i < 10 && session.resultsScore === null; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    session = await requireSession(sessionId)
  }
  if (session.resultsScore === null && session.resultsSubmission) {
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
export async function submitCrucibleFluencyTask(sessionId: string, followUpPrompt: string): Promise<CrucibleAiGradeResult & { generatedResponse: string | null }> {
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
      fluencyScore: grade.score,
      fluencyFeedback: grade.feedback,
      state: 'TOOLS',
      ...gradeBookkeeping(session, 'fluency', grade, generatedResponse ? 1 : 0),
    },
  })
  captureServerEvent(session.candidateId ?? session.id, 'crucible_fluency_task', {
    score: grade.score,
    rateLimited: !allowed,
    generationFailed: allowed && !generatedResponse,
  })

  return { ...grade, generatedResponse }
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
  // AI-graded parts that fell back to the neutral score.
  estimatedParts: number
}

// Scored here, immediately once AI-tools disclosure lands — that's the
// last input the final score reads (resume, submitted or skipped
// afterward, is never part of scoring — see scoring.ts and its dedicated
// purity test). QA is recomputed here (cheap, deterministic) from the
// selections/verdict stored back in submitCrucibleChallenge, at whichever
// tier the candidate finalized on.
type ScorableSession = NonNullable<Awaited<ReturnType<typeof prisma.crucibleSession.findUnique>>>

// Scores a session from its stored inputs (pure apart from content lookup)
// and builds what the results screen shows. Used at scoring time and again
// when a candidate reloads the page after scoring.
function buildResultSummary(session: ScorableSession, aiTools: { tools: string[]; bestMove: string }) {
  if (!session.variant) throw new Error('Session has no variant.')
  const qa = scoreQaSubmission(
    session.variant,
    session.qaTier,
    { selectedOptionIds: (session.selectedOptionIds as string[] | null) ?? [], verdict: session.verdict ?? 'SHIP' },
    session.qaScenarioId
  )
  const tiersReached = { qa: session.qaTier, prompt: session.promptTier, dataset: session.datasetTier }
  const result = combineCrucibleScores(
    qa,
    session.promptScore ?? 0,
    session.datasetScore ?? 0,
    session.resultsScore ?? 0,
    session.fluencyScore ?? 0,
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
    estimatedParts: session.aiGradeFallbackCount,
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
    estimated_parts: session.aiGradeFallbackCount,
  })

  return summary
}

// ── Pick up where you left off ──
// The session id lives in a 7-day httpOnly cookie, so a reload (or coming
// back later in the same browser) can continue the attempt instead of
// starting over. Read by the /noexperience/test page on the server.
export type CrucibleResumeState = {
  sessionId: string
  variant: CrucibleVariantKey
  jobIntent: CrucibleJobIntentKey | null
  state: 'CHALLENGE' | 'PROMPT_TASK' | 'DATASET_TASK' | 'RESULTS_TASK' | 'FLUENCY_TASK' | 'TOOLS' | 'RESUME'
  qaTier: CrucibleTierKey
  qaScenarioId: string | null
  promptTier: CrucibleTierKey
  datasetTier: CrucibleTierKey
  hasEmail: boolean
  email: string | null
  // Set once scored (state RESUME): what the results screen needs.
  result: CrucibleResultSummary | null
}

export async function getCrucibleResumeState(): Promise<CrucibleResumeState | null> {
  const cookieStore = await cookies()
  const id = cookieStore.get(SESSION_COOKIE)?.value
  if (!id) return null
  const session = await prisma.crucibleSession.findUnique({ where: { id } })
  if (!session || !session.variant) return null
  if (session.state === 'STARTED' || session.state === 'SCORED') return null
  const result =
    session.state === 'RESUME'
      ? buildResultSummary(session, (session.aiTools as { tools: string[]; bestMove: string } | null) ?? { tools: [], bestMove: '' }).summary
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
    hasEmail: !!session.email,
    email: session.email,
    result,
  }
}

// "Start over" from a resumed attempt: forgets the cookie so the next
// start creates a fresh session. The old row is left as it is.
export async function forgetCrucibleSession(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}

export async function submitCrucibleResume(sessionId: string, file: File | null, shareConsent: boolean): Promise<void> {
  const session = await requireSession(sessionId)

  let filePath: string | null = null
  let fileName: string | null = null
  let fileType: 'pdf' | 'docx' = 'pdf'
  if (file && file.size > 0) {
    // Unauthenticated session upload: size, type and bytes are checked before
    // anything is stored or handed to the PDF/DOCX parsers.
    const check = await validateUpload(file, 'resume', 10 * 1024 * 1024)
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
      ...(filePath ? { leaderboardDisplayName, leaderboardNameDecidedAt: new Date() } : {}),
      state: 'SCORED',
      completedAt: new Date(),
    },
  })

  captureServerEvent(session.candidateId ?? session.id, 'crucible_resume', { uploaded: !!filePath, shareConsent: resumeShareConsent })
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
  if (previous.completedAt && Date.now() - previous.completedAt.getTime() < RETRY_WAIT_MS) {
    throw new Error('You can retry with a new challenge 24 hours after your last attempt.')
  }
  // Same track, a scenario they have not seen (the pool has several per
  // tier). Before the pool, a retry had to switch discipline to show new
  // content.
  const nextVariant: CrucibleVariantKey = previous.variant ?? 'BUSINESS'
  const qaScenarioId = pickQaScenarioId(nextVariant, 'EASY', previous.qaScenarioId ? [previous.qaScenarioId] : [])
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
    },
  })

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, session.id, { httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 7, path: '/', secure: process.env.NODE_ENV === 'production' })

  captureServerEvent(session.candidateId ?? session.id, 'crucible_retry', { previousSessionId, variant: nextVariant })

  return { sessionId: session.id, variant: nextVariant }
}
