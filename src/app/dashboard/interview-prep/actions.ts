'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { generateCoreNarrative } from '@/lib/narrative/generate-core-narrative'
import { generateAdaptations } from '@/lib/narrative/generate-adaptations'
import { generateToughAnswer } from '@/lib/interview-prep/generate-tough-answer'
import { evaluatePracticeAnswer, type PracticeEvaluation } from '@/lib/interview-prep/evaluate-practice-answer'
import { generateThankYouEmail, type ThankYouEmailInput } from '@/lib/interview-prep/generate-thank-you-email'
import { fetchJobPosting } from '@/lib/jobs/fetch-job-posting'
import { captureServerEvent } from '@/lib/posthog/server'
import { estimateActionEffort } from '@/lib/weekly/action-effort'
import { getCurrentWeekSprint, autoCompleteEngagementAction } from '@/lib/weekly/sprint'
import { withUserAiOr } from '@/lib/ai-spend/user-scope'
import { aiBudgetMessage } from '@/lib/ai-spend/user-budget'

async function getAuthedProfile() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  return getOrCreateCandidateProfile(user.id)
}

// One-time CORE_NARRATIVE_COMPLETE bonus — the default narrative's
// coreStatement can only ever be first-created via generateCoreStatement() or
// updateCoreStatement() below (confirmed: generateCoreNarrative's no-id path
// has no other caller), so this single guarded helper covers both.
async function creditCoreNarrativeIfFirstTime(candidateId: string) {
  const profile = await prisma.candidateProfile.findUnique({
    where: { id: candidateId },
    select: { coreNarrativeBonusAt: true },
  })
  if (!profile || profile.coreNarrativeBonusAt) return

  await prisma.candidateProfile.update({
    where: { id: candidateId },
    data: { coreNarrativeBonusAt: new Date() },
  })
  const sprint = await getCurrentWeekSprint(candidateId)
  if (sprint) {
    const effort = estimateActionEffort({ actionType: 'CORE_NARRATIVE_COMPLETE' })
    await autoCompleteEngagementAction(candidateId, {
      actionType: 'CORE_NARRATIVE_COMPLETE',
      text: 'Draft your Core Narrative Statement',
      points: effort.points,
      estimatedMinutes: effort.minutes,
    })
  }
}

// Split into two separate Server Action round-trips (rather than one
// function doing both LLM calls) — chaining two sequential Anthropic calls
// in a single serverless invocation was flirting with Vercel's function
// duration limit and occasionally killed the connection outright ("This
// page couldn't load" in the browser, mid-generation). Each call is now its
// own invocation, so neither individually risks the ceiling. Both still fire
// back-to-back from one button click — see MyStoryTab's handleGenerate.
export async function generateCoreStatement() {
  const profile = await getAuthedProfile()
  if (!profile) return

  await generateCoreNarrative(profile.id)
  revalidatePath('/dashboard/interview-prep')
  revalidatePath('/dashboard/marketing-plan')
}

export async function generateStoryAdaptations() {
  const profile = await getAuthedProfile()
  if (!profile) return

  await generateAdaptations(profile.id)
  await creditCoreNarrativeIfFirstTime(profile.id)
  revalidatePath('/dashboard/interview-prep')
  revalidatePath('/dashboard/marketing-plan')
}

export async function updateCoreStatement(newStatement: string) {
  const profile = await getAuthedProfile()
  if (!profile) return

  const trimmed = newStatement.trim()
  if (!trimmed) return

  const existing = await prisma.candidateNarrative.findFirst({
    where: { candidateId: profile.id },
    orderBy: { generatedAt: 'asc' },
  })

  if (existing) {
    await prisma.candidateNarrative.update({ where: { id: existing.id }, data: { coreStatement: trimmed } })
  } else {
    await prisma.candidateNarrative.create({
      data: { candidateId: profile.id, coreStatement: trimmed, adaptations: {} },
    })
  }
  await generateAdaptations(profile.id)
  await creditCoreNarrativeIfFirstTime(profile.id)
  revalidatePath('/dashboard/interview-prep')
  revalidatePath('/dashboard/marketing-plan')
}

export async function requestToughAnswer(question: string): Promise<string | null> {
  const profile = await getAuthedProfile()
  if (!profile) return null

  try {
    return await generateToughAnswer(profile.id, question)
  } catch (error) {
    if (aiBudgetMessage(error)) return null
    throw error
  }
}

export async function requestToughAnswerFeedback(
  question: string,
  answerText: string,
  redraftCount = 0
): Promise<PracticeEvaluation | null> {
  const profile = await getAuthedProfile()
  if (!profile) return null

  const evaluation = await withUserAiOr({ userId: profile.id, feature: 'practice_answer_review' }, () => evaluatePracticeAnswer(question, answerText, profile.activeJobDescription), () => null)
  captureServerEvent(profile.id, 'tough_question_answered', { redraftCount })
  await creditInterviewPrepAction(profile.id)
  return evaluation
}

export async function requestPracticeEvaluation(
  question: string,
  answerText: string,
  redraftCount = 0
): Promise<PracticeEvaluation | null> {
  const profile = await getAuthedProfile()
  if (!profile) return null
  if (!answerText.trim()) return null

  const evaluation = await withUserAiOr({ userId: profile.id, feature: 'practice_answer_review' }, () => evaluatePracticeAnswer(question, answerText, profile.activeJobDescription), () => null)
  captureServerEvent(profile.id, 'interview_response_submitted', { redraftCount })
  await creditInterviewPrepAction(profile.id)
  return evaluation
}

// Real signal behind the "Complete a mock interview" Action Plan item —
// answering an actual practice or tough question, not a self-report "Mark
// done" click (see INTERVIEW_PREP in AUTO_DETECTED_ACTION_TYPES). Called
// from both answer-evaluation paths above; autoCompleteEngagementAction
// itself is the idempotency guard (one credit per week no matter how many
// questions are answered).
async function creditInterviewPrepAction(candidateId: string) {
  const sprint = await getCurrentWeekSprint(candidateId)
  if (!sprint) return
  const effort = estimateActionEffort({ actionType: 'INTERVIEW_PREP' })
  await autoCompleteEngagementAction(candidateId, {
    actionType: 'INTERVIEW_PREP',
    text: 'Complete a mock interview',
    points: effort.points,
    estimatedMinutes: effort.minutes,
  })
}

export async function requestThankYouEmail(input: ThankYouEmailInput): Promise<string | null> {
  const profile = await getAuthedProfile()
  if (!profile) return null

  const note = await withUserAiOr({ userId: profile.id, feature: 'thank_you_note' }, () => generateThankYouEmail({ ...input, jobDescription: profile.activeJobDescription }), () => null)
  captureServerEvent(profile.id, 'thank_you_note_generated')
  return note
}

export async function updateActiveJobDescription(text: string) {
  const profile = await getAuthedProfile()
  if (!profile) return

  await prisma.candidateProfile.update({
    where: { id: profile.id },
    data: { activeJobDescription: text.trim() || null },
  })
  revalidatePath('/dashboard/interview-prep')
}

export async function fetchActiveJobDescriptionFromUrl(
  url: string
): Promise<{ success: boolean; text: string | null }> {
  const profile = await getAuthedProfile()
  if (!profile) return { success: false, text: null }

  const result = await fetchJobPosting(url)
  if (result.status !== 'success' || !result.text) return { success: false, text: null }

  await prisma.candidateProfile.update({
    where: { id: profile.id },
    data: { activeJobDescription: result.text },
  })
  revalidatePath('/dashboard/interview-prep')
  return { success: true, text: result.text }
}

export async function updateComfortCheck(fields: {
  storyComfort: number
  interviewComfort: number
  elevatorPitchReady: number
}) {
  const profile = await getAuthedProfile()
  if (!profile) return

  // A Server Action is a public POST endpoint, so the TS type above isn't
  // enforced at runtime — pick and clamp each field instead of spreading the
  // caller's object into the update (which would let a candidate set any
  // CandidateProfile column).
  const rating = (v: unknown) => {
    const n = Math.round(Number(v))
    return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : undefined
  }
  const storyComfort = rating(fields?.storyComfort)
  const interviewComfort = rating(fields?.interviewComfort)
  const elevatorPitchReady = rating(fields?.elevatorPitchReady)
  if (storyComfort === undefined || interviewComfort === undefined || elevatorPitchReady === undefined) return

  await prisma.candidateProfile.update({
    where: { id: profile.id },
    data: { storyComfort, interviewComfort, elevatorPitchReady },
  })

  // One-time points award for the first Comfort Check submission — mirrors
  // networkComfortBonusAt. Also the one-time unlock gate for the recurring
  // INTERVIEW_BEHAVIORAL_PRACTICE action (see RECURRING_ACTION_TYPES). The
  // completion flag is set unconditionally, not nested inside the
  // sprint-exists check — see the comment on the equivalent block in
  // network/actions.ts for why.
  if (!profile.comfortCheckBonusAt) {
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { comfortCheckBonusAt: new Date() },
    })
    const sprint = await getCurrentWeekSprint(profile.id)
    if (sprint) {
      const effort = estimateActionEffort({ actionType: 'COMFORT_CHECK_CONFIRM' })
      await autoCompleteEngagementAction(profile.id, {
        actionType: 'COMFORT_CHECK_CONFIRM',
        text: 'Complete the Interview Prep Comfort Check',
        points: effort.points,
        estimatedMinutes: effort.minutes,
      })
    }
  }

  revalidatePath('/dashboard/interview-prep')
}
