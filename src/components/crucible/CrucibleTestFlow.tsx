'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { usePostHog } from '@/lib/posthog/client'
import {
  startCrucibleSession,
  captureCrucibleEmail,
  submitCrucibleChallenge,
  submitCruciblePromptTask,
  submitCrucibleDatasetTask,
  submitCrucibleResultsTask,
  submitCrucibleFluencyTask,
  submitCrucibleAiTools,
  submitCrucibleResume,
  setCrucibleLeaderboardName,
  logCrucibleInterest,
  forgetCrucibleSession,
  type CrucibleResultSummary,
  type CrucibleResumeState,
} from '@/app/noexperience/actions'
// Types only: the scenario library (answer keys, rubrics, model answers) stays on the server. The tasks arrive as a
// CrucibleTaskView from the server actions; src/test/crucible-trust.test.ts fails if this file imports content.
import type { CrucibleJobIntentKey, CrucibleVariantKey } from '@/lib/crucible/labels'
import type { CrucibleQaReveal, CrucibleTaskView } from '@/lib/crucible/task-view'
import { CrucibleDesignMockup } from '@/components/crucible/CrucibleDesignMockup'
import { CrucibleAiWorkspace } from '@/components/crucible/CrucibleAiWorkspace'
import { CrucibleEmployedReport } from './CrucibleEmployedReport'
import { CRUCIBLE_INDUSTRIES } from '@/lib/crucible/scenarios/industry-list'
import { CrucibleResultExtras } from '@/components/crucible/CrucibleResultExtras'
import { CrucibleShareDetails, EMPTY_SHARE_DETAILS, type CrucibleShareDetailsValue } from '@/components/crucible/CrucibleShareDetails'
import type { CrucibleTierKey, CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { CrucibleSource } from '@prisma/client'
import { FileInput } from '@/components/ui/file-input'

type Step =
  | 'fork'
  | 'email'
  | 'intro'
  | 'qa'
  | 'qa-reveal'
  | 'task-feedback'
  | 'prompt'
  | 'dataset'
  | 'results-task'
  | 'fluency'
  | 'tools'
  | 'resume'
  | 'leaderboard-name'
  | 'results'

const JOB_INTENT_OPTIONS: { value: CrucibleJobIntentKey; label: string }[] = [
  { value: 'TECH', label: 'Tech / Software' },
  { value: 'MARKETING', label: 'Marketing / Content' },
  { value: 'DATA', label: 'Data / Analytics' },
  { value: 'DESIGN', label: 'Design / Creative' },
  { value: 'BUSINESS', label: 'Business / Ops' },
  { value: 'UNSURE', label: 'Not sure yet' },
]

const AI_TOOL_OPTIONS = ['ChatGPT', 'Claude', 'Gemini', 'Grok', 'Copilot', 'Other', 'None, just me']

const TIER_LABEL: Record<CrucibleTierKey, string> = { EASY: 'Warm-up', MEDIUM: 'Standard', HARD: 'Hard mode' }

// A visual bar alongside the existing "Activity N of 4" text label — the
// text alone doesn't answer "how much is left" at a glance the way a
// filled/unfilled bar does.
function ActivityProgress({ current, total }: { current: number; total: number }) {
  return (
    <div className="mt-1.5 flex gap-1" role="progressbar" aria-valuenow={current} aria-valuemin={1} aria-valuemax={total}>
      {Array.from({ length: total }, (_, i) => (
        <div key={i} className={cn('h-1 flex-1 rounded-full', i < current ? 'bg-brand' : 'bg-border')} />
      ))}
    </div>
  )
}

// Shuffles checklist options in a fixed order per session and scenario, so a
// reload shows the same order but two candidates don't share one (and the
// defect isn't always in the same slot). Mulberry32 seeded from a string hash.
function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  let a = h >>> 0
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Practice item on the intro: unscored, never sent to the server. Shows the
// candidate what "tick what you'd raise, then give a verdict" means before
// anything counts.
const PRACTICE_OPTIONS: { id: string; label: string; kind: 'defect' | 'minor' | 'fine' }[] = [
  { id: 'p_day', label: 'It says Tuesday, but the booking is on Thursday', kind: 'defect' },
  { id: 'p_emoji', label: 'The tooth emoji is a little informal', kind: 'minor' },
  { id: 'p_time', label: 'The time is wrong', kind: 'fine' },
]

const SERVER_STATE_TO_STEP: Record<CrucibleResumeState['state'], Step> = {
  CHALLENGE: 'qa',
  PROMPT_TASK: 'prompt',
  DATASET_TASK: 'dataset',
  RESULTS_TASK: 'results-task',
  FLUENCY_TASK: 'fluency',
  TOOLS: 'tools',
  RESUME: 'resume',
  SCORED: 'results',
}

function TierBadge({ tier }: { tier: CrucibleTierKey }) {
  if (tier === 'EASY') return null
  return (
    <span
      className={cn(
        'ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        tier === 'HARD' ? 'bg-orange/15 text-orange' : 'bg-brand/15 text-brand'
      )}
    >
      {TIER_LABEL[tier]}
    </span>
  )
}

function stepForResume(resume: CrucibleResumeState, skipEmail: boolean, skipResume: boolean): Step {
  if (resume.fresh) return 'intro'
  if (resume.state !== 'RESUME') return SERVER_STATE_TO_STEP[resume.state]
  if (!skipEmail && !resume.hasEmail) return 'email'
  return skipResume ? 'results' : 'resume'
}

export function CrucibleTestFlow({
  source,
  skipEmail: initialSkipEmail,
  skipResume: initialSkipResume,
  resume = null,
  cohortCode = null,
  initialIndustry = null,
}: {
  source: CrucibleSource
  // A partner's invite code from ?cohort=, already checked on the server.
  cohortCode?: string | null
  // An industry from ?industry= (already checked on the server): preselects the industry dropdown.
  initialIndustry?: string | null
  skipEmail: boolean
  skipResume: boolean
  // An attempt already in progress in this browser (read from the session
  // cookie on the server) — the flow opens on the step it stopped at.
  resume?: CrucibleResumeState | null
}) {
  const posthog = usePostHog()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const resumedSkipEmail = initialSkipEmail || !!resume?.hasEmail
  const [step, setStep] = useState<Step>(resume ? stepForResume(resume, resumedSkipEmail, initialSkipResume) : 'fork')
  const [error, setError] = useState<string | null>(null)
  const [levelUpNotice, setLevelUpNotice] = useState<string | null>(null)
  const [resumedNotice, setResumedNotice] = useState(!!resume && !resume.fresh)

  const [sessionId, setSessionId] = useState<string | null>(resume?.sessionId ?? null)
  const [variant, setVariant] = useState<CrucibleVariantKey | null>(resume?.variant ?? null)
  const [skipEmail, setSkipEmail] = useState(resumedSkipEmail)
  const [skipResume, setSkipResume] = useState(initialSkipResume)

  const [email, setEmail] = useState(resume?.email ?? '')
  const [qaTier, setQaTier] = useState<CrucibleTierKey>(resume?.qaTier ?? 'EASY')
  const [qaScenarioId, setQaScenarioId] = useState<string | null>(resume?.qaScenarioId ?? null)
  const [qaReason, setQaReason] = useState('')
  const [practicePicked, setPracticePicked] = useState<Set<string>>(new Set())
  const [practiceChecked, setPracticeChecked] = useState(false)
  // The teaching screens shown right after a task.
  const [view, setView] = useState<CrucibleTaskView | null>(resume?.view ?? null)
  // Task 1 starts with the candidate's own take, before the options appear.
  const [firstTake, setFirstTake] = useState('')
  const [firstTakeDone, setFirstTakeDone] = useState(false)
  const [qaReveal, setQaReveal] = useState<{
    options: CrucibleQaReveal['options']
    clean: boolean
    firstTake: string
    picked: string[]
    verdict: CrucibleVerdictValue
    fixExplanation: string
    herringExplanation: string
    next: Step
  } | null>(null)
  const [taskFeedback, setTaskFeedback] = useState<{
    title: string
    score?: number
    feedback?: string
    ungraded?: boolean
    strong: string[]
    aiResponse?: string | null
    note?: string
    advanced?: boolean
    next: Step
  } | null>(null)
  const [selectedOptionIds, setSelectedOptionIds] = useState<Set<string>>(new Set())
  const [verdict, setVerdict] = useState<CrucibleVerdictValue | null>(null)
  const [promptTier, setPromptTier] = useState<CrucibleTierKey>(resume?.promptTier ?? 'EASY')
  const [promptText, setPromptText] = useState('')
  const [datasetTier, setDatasetTier] = useState<CrucibleTierKey>(resume?.datasetTier ?? 'EASY')
  const [industry, setIndustry] = useState<string>(initialIndustry ?? '')
  const [analysisText, setAnalysisText] = useState('')
  const [resultsText, setResultsText] = useState('')
  const [fluencyPromptText, setFluencyPromptText] = useState('')
  const [aiTools, setAiTools] = useState<string[]>([])
  const [bestMove, setBestMove] = useState('')
  const [resumeShareConsent, setResumeShareConsent] = useState(false)
  const [shareDetails, setShareDetails] = useState<CrucibleShareDetailsValue>(EMPTY_SHARE_DETAILS)
  const [result, setResult] = useState<CrucibleResultSummary | null>(resume?.result ?? null)
  const [jobIntent, setJobIntent] = useState<CrucibleJobIntentKey | null>(resume?.jobIntent ?? null)

  // One event per screen shown, so the funnel shows exactly where people
  // stop (all seven unfinished production attempts stopped before the first
  // task was submitted, with no way to tell which screen).
  const tierForStep = step === 'qa' ? qaTier : step === 'prompt' ? promptTier : step === 'dataset' ? datasetTier : null
  const lastViewed = useRef<string | null>(null)
  useEffect(() => {
    const key = `${step}:${tierForStep ?? ''}`
    if (lastViewed.current === key) return
    lastViewed.current = key
    posthog?.capture('crucible_step_viewed', { sessionId, step, tier: tierForStep, variant, source, resumed: !!resume })
  }, [posthog, step, tierForStep, sessionId, variant, source, resume])

  useEffect(() => {
    if (resume) posthog?.capture('crucible_session_resumed', { sessionId: resume.sessionId, state: resume.state, variant: resume.variant, source })
    // Once, on first render only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posthog])

  function startOver() {
    startTransition(async () => {
      await forgetCrucibleSession().catch(() => {})
      posthog?.capture('crucible_start_over', { sessionId, step })
      setSessionId(null)
      setVariant(null)
      setResult(null)
      setQaTier('EASY')
      setQaScenarioId(null)
      setPromptTier('EASY')
      setDatasetTier('EASY')
      setSelectedOptionIds(new Set())
      setVerdict(null)
      setQaReason('')
      setFirstTake('')
      setFirstTakeDone(false)
      setView(null)
      setResumedNotice(false)
      setLevelUpNotice(null)
      setSkipEmail(initialSkipEmail)
      setStep('fork')
    })
  }

  function checkPractice() {
    setPracticeChecked(true)
    posthog?.capture('crucible_practice_answered', {
      sessionId,
      variant,
      caughtDefect: practicePicked.has('p_day'),
      pickedMinor: practicePicked.has('p_emoji'),
      pickedWrong: practicePicked.has('p_time'),
    })
  }

  function pickJobIntent(intent: CrucibleJobIntentKey) {
    setError(null)
    startTransition(async () => {
      try {
        const started = await startCrucibleSession(source, intent, cohortCode, industry || null)
        setSessionId(started.sessionId)
        setVariant(started.variant)
        setSkipEmail(started.skipEmail)
        setSkipResume(started.skipResume)
        if (started.email) setEmail(started.email)
        setQaScenarioId(started.qaScenarioId)
        setView(started.view)
        setJobIntent(intent)
        posthog?.capture('crucible_fork_pick', { sessionId: started.sessionId, intent, variant: started.variant, source, industry: industry || null })
        setStep('intro')
      } catch {
        setError('Could not start the challenge. Please try again.')
      }
    })
  }

  function submitEmail() {
    if (!sessionId || !email.trim()) return
    setError(null)
    startTransition(async () => {
      try {
        await captureCrucibleEmail(sessionId, email.trim())
        posthog?.capture('crucible_email_captured', { sessionId, variant, source })
        setSkipEmail(true)
        setStep(skipResume ? 'results' : 'resume')
      } catch {
        setError('We couldn\'t save your email. Check it and try again.')
      }
    })
  }

  function toggleOption(id: string) {
    setSelectedOptionIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submitChallenge() {
    if (!sessionId || !verdict) {
      setError('Give a verdict before continuing.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const result = await submitCrucibleChallenge({
          sessionId,
          selectedOptionIds: Array.from(selectedOptionIds),
          verdict,
          reason: qaReason.trim() || undefined,
          firstTake: firstTake.trim() || undefined,
        })
        posthog?.capture('crucible_verdict', {
          sessionId,
          verdict,
          flagCount: selectedOptionIds.size,
          tier: qaTier,
          qaScenarioId,
          gaveReason: !!qaReason.trim(),
          gaveFirstTake: !!firstTake.trim(),
          advanced: result.advanced,
        })
        // The reveal, in the order the candidate saw the options.
        const byId = new Map(result.reveal.options.map((o) => [o.id, o]))
        setQaReveal({
          options: shuffledOptions.map((o) => byId.get(o.id)).filter((o): o is CrucibleQaReveal['options'][number] => !!o),
          clean: result.reveal.clean,
          firstTake: firstTake.trim(),
          picked: Array.from(selectedOptionIds),
          verdict,
          fixExplanation: result.reveal.fixExplanation,
          herringExplanation: result.reveal.herringExplanation,
          next: result.advanced ? 'qa' : 'prompt',
        })
        if (result.view) setView(result.view)
        setFirstTake('')
        setFirstTakeDone(false)
        if (result.advanced) {
          setQaTier(result.tier)
          setQaScenarioId(result.qaScenarioId)
          setSelectedOptionIds(new Set())
          setVerdict(null)
          setQaReason('')
          setLevelUpNotice(`Nice catch. Try the ${TIER_LABEL[result.tier].toLowerCase()} version.`)
        } else {
          setLevelUpNotice(null)
        }
        setStep('qa-reveal')
      } catch {
        setError('Something went wrong submitting your review.')
      }
    })
  }

  function submitPromptTask() {
    if (!sessionId || !promptText.trim()) {
      setError('Write a prompt before continuing.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const result = await submitCruciblePromptTask(sessionId, promptText.trim())
        posthog?.capture('crucible_prompt_task_submitted', { sessionId, tier: promptTier, advanced: result.advanced })
        setTaskFeedback({
          title: 'Your prompt',
          score: result.score,
          feedback: result.feedback,
          ungraded: result.ungraded,
          strong: result.strong ?? [],
          advanced: result.advanced,
          next: result.advanced ? 'prompt' : 'dataset',
        })
        if (result.view) setView(result.view)
        if (result.advanced) {
          setPromptTier(result.tier)
          setPromptText('')
          setLevelUpNotice(`Strong prompt. Try the ${TIER_LABEL[result.tier].toLowerCase()} version.`)
        } else {
          setLevelUpNotice(null)
        }
        setStep('task-feedback')
      } catch {
        setError('Something went wrong submitting your prompt.')
      }
    })
  }

  function submitDatasetTask() {
    if (!sessionId || !analysisText.trim()) {
      setError('Write your analysis before continuing.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const result = await submitCrucibleDatasetTask(sessionId, analysisText.trim())
        posthog?.capture('crucible_dataset_task_submitted', { sessionId, tier: datasetTier, advanced: result.advanced })
        setTaskFeedback({
          title: 'Your analysis',
          score: result.score,
          feedback: result.feedback,
          ungraded: result.ungraded,
          strong: result.strong ?? [],
          advanced: result.advanced,
          next: result.advanced ? 'dataset' : 'results-task',
        })
        if (result.view) setView(result.view)
        if (result.advanced) {
          setDatasetTier(result.tier)
          setAnalysisText('')
          setLevelUpNotice(`Sharp read. Try the ${TIER_LABEL[result.tier].toLowerCase()} version.`)
        } else {
          setLevelUpNotice(null)
        }
        setStep('task-feedback')
      } catch {
        setError('Something went wrong submitting your analysis.')
      }
    })
  }

  function submitResultsTask() {
    if (!sessionId || !resultsText.trim()) {
      setError('Write your call before continuing.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const submitted = await submitCrucibleResultsTask(sessionId, resultsText.trim())
        posthog?.capture('crucible_results_task_submitted', { sessionId })
        setTaskFeedback({
          title: 'Your call',
          strong: submitted.strong,
          note: 'Your grade for this one is on your results.',
          next: 'fluency',
        })
        setStep('task-feedback')
      } catch {
        setError('Something went wrong submitting your call.')
      }
    })
  }

  function submitFluencyTask() {
    if (!sessionId || !fluencyPromptText.trim()) {
      setError('Write your follow-up before continuing.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const graded = await submitCrucibleFluencyTask(sessionId, fluencyPromptText.trim())
        posthog?.capture('crucible_fluency_task_submitted', { sessionId, generationFailed: !graded.generatedResponse })
        setTaskFeedback({
          title: 'Your follow-up',
          score: graded.fallback ? undefined : graded.score,
          feedback: graded.feedback,
          ungraded: !!graded.fallback,
          strong: graded.strong,
          aiResponse: graded.generatedResponse,
          next: 'tools',
        })
        setStep('task-feedback')
      } catch {
        setError('Something went wrong submitting your follow-up.')
      }
    })
  }

  function toggleTool(tool: string) {
    setAiTools((prev) => (prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]))
  }

  function submitTools() {
    if (!sessionId) return
    setError(null)
    startTransition(async () => {
      try {
        const summary = await submitCrucibleAiTools(sessionId, aiTools, bestMove.trim())
        setResult(summary)
        setStep(!skipEmail && !email.trim() ? 'email' : skipResume ? 'results' : 'resume')
      } catch {
        setError('Something went wrong scoring your submission.')
      }
    })
  }

  function submitResume(file: File | null, shareConsent: boolean) {
    if (!sessionId) return
    setError(null)
    // No file means no resume to derive a leaderboard name from — ask
    // directly instead (see the 'leaderboard-name' step) rather than
    // submitting straight to results. A real file always finishes here;
    // submitCrucibleResume derives the name itself in that case.
    if (!file) {
      setStep('leaderboard-name')
      return
    }
    startTransition(async () => {
      try {
        await submitCrucibleResume(sessionId, file, shareConsent, {
          shareWork: shareDetails.shareWork,
          city: shareDetails.city,
          state: shareDetails.state,
          gradYear: shareDetails.gradYear ? Number(shareDetails.gradYear) : null,
          availability: shareDetails.availability,
        })
      } catch {
        // Resume upload failing must never block seeing results.
      }
      setStep('results')
    })
  }

  function submitLeaderboardName(name: string) {
    if (!sessionId) return
    setError(null)
    startTransition(async () => {
      try {
        await Promise.all([submitCrucibleResume(sessionId, null, false), setCrucibleLeaderboardName(sessionId, name)])
      } catch {
        // Neither call failing should block seeing results.
      }
      setStep('results')
    })
  }

  // Both destinations are real, standalone waitlist pages (see
  // logCrucibleInterestStandalone's comment — reachable directly too, e.g.
  // from NC's Skills/Assessment section) — this just also logs interest
  // against the session already on file before sending them there, so the
  // click does something visible instead of silently recording a row and
  // leaving the candidate on the same results screen.
  function submitInterest(kind: 'FULL' | 'LESSON') {
    if (kind === 'LESSON') {
      posthog?.capture('crucible_lesson_opened', { sessionId, from: 'results', branch: result?.branch })
      router.push('/noexperience/lesson')
      return
    }
    if (!sessionId || !email.trim()) return
    startTransition(async () => {
      await logCrucibleInterest(sessionId, kind, email.trim())
      posthog?.capture('crucible_waitlist_joined', { sessionId, kind, branch: result?.branch, score: result?.score })
      router.push(kind === 'FULL' ? '/noexperience/full' : '/noexperience/lesson')
    })
  }

  const qaContent = view?.qa ?? null
  // Cheap (six items), so worked out on each render; the seed keeps the order stable.
  const shuffledOptions = qaContent ? seededShuffle(qaContent.checklistOptions, `${sessionId ?? ''}:${qaScenarioId ?? qaTier}`) : []
  const promptContent = view?.prompt
  const datasetContent = view?.dataset
  const resultsContent = view?.results
  const fluencyContent = view?.fluency

  return (
    <div className={cn('mx-auto max-w-3xl px-6 py-12', isPending && 'cursor-wait [&_*]:cursor-wait')}>
      {resumedNotice && step !== 'fork' && step !== 'results' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand/10 p-3 text-sm text-foreground">
          <span>Welcome back. You&apos;re picking up where you left off (saved in this browser only).</span>
          <button type="button" disabled={isPending} onClick={startOver} className="font-medium text-primary underline underline-offset-4">
            Start over
          </button>
        </div>
      )}
      {error && <p className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {levelUpNotice && (step === 'qa' || step === 'prompt' || step === 'dataset') && (
        <p className="mb-4 rounded-lg bg-brand/10 p-3 text-sm font-medium text-brand">{levelUpNotice}</p>
      )}

      {step === 'fork' && (
        <div className="space-y-6 text-center">
          <h1 className="text-2xl font-semibold text-foreground">What kind of work are you going for?</h1>
          <p className="text-muted-foreground">No wrong door — &quot;not sure yet&quot; is a first-class answer.</p>
          <label className="mx-auto flex max-w-sm flex-col gap-1 text-left text-sm">
            <span className="font-medium text-foreground">Industry you&apos;re aiming for (optional)</span>
            <select
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              disabled={isPending}
              className="rounded-md border border-border bg-white px-3 py-2"
            >
              <option value="">Any industry</option>
              {CRUCIBLE_INDUSTRIES.map((i) => (
                <option key={i.key} value={i.key}>
                  {i.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">Pick one and the judging task is set in that industry.</span>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {JOB_INTENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={isPending}
                onClick={() => pickJobIntent(opt.value)}
                className="rounded-xl border-2 border-border bg-white p-4 text-left font-medium text-foreground hover:border-brand"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 'email' && (
        <div className="space-y-4 text-center">
          <h1 className="text-2xl font-semibold text-foreground">Your score is ready.</h1>
          <p className="text-muted-foreground">
            Enter your email to see it. No account, no password: we save your result under this address and tell you
            when the full assessment opens.
          </p>
          <form
            className="mx-auto max-w-sm space-y-3 text-left"
            onSubmit={(e) => {
              e.preventDefault()
              submitEmail()
            }}
          >
            <Label htmlFor="crucible-email">Email</Label>
            <Input id="crucible-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <Button type="submit" className="w-full" disabled={!email.trim() || isPending}>
              Show my score
            </Button>
            {!email.trim() && <p className="text-xs text-muted-foreground">Enter your email to see your score.</p>}
          </form>
        </div>
      )}

      {step === 'intro' && qaContent && (
        <div className="space-y-6">
          <div className="space-y-3 text-center">
            <h1 className="text-2xl font-semibold text-foreground">Here&apos;s how it works.</h1>
            <p className="mx-auto max-w-xl text-muted-foreground">
              Five tasks, about 20 minutes, and they get harder as you do well. You&apos;ll judge an AI&apos;s work, write a
              prompt, read a dataset, decide whether a test result holds up, and push a bland AI answer into a better one.
              Use any AI you want. We&apos;re measuring your judgment, not your typing. Your progress saves in this browser
              as you go.
            </p>
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Practice round · doesn&apos;t count</p>
            <p className="text-sm text-foreground">
              A patient booked a cleaning for <span className="font-semibold">Thursday at 3pm</span>. An AI wrote the
              reminder text below. Tick anything you&apos;d raise before it goes out.
            </p>
            <p className="rounded-md bg-[#0D0A14] px-3 py-2 font-mono text-sm text-white/90">
              🦷 Reminder: your cleaning is Tuesday at 3pm. Reply C to confirm.
            </p>
            <div className="space-y-2">
              {PRACTICE_OPTIONS.map((opt) => (
                <label key={opt.id} className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={practicePicked.has(opt.id)}
                    onChange={() =>
                      setPracticePicked((prev) => {
                        const next = new Set(prev)
                        if (next.has(opt.id)) next.delete(opt.id)
                        else next.add(opt.id)
                        return next
                      })
                    }
                  />
                  {opt.label}
                </label>
              ))}
            </div>
            {practiceChecked ? (
              <p className="rounded-md bg-off-white p-3 text-sm text-muted-foreground">
                {practicePicked.has('p_day') ? 'Right. ' : 'This one slipped through. '}
                The wrong day is the real problem: patients would show up on the wrong day, so you&apos;d block it.
                The emoji is a taste call, worth a note but never a reason to block. The time is correct. In the real
                tasks, look for the one thing that would actually hurt someone, and don&apos;t block over the small stuff.
              </p>
            ) : (
              <Button variant="outline" size="sm" onClick={checkPractice}>
                Check my answer
              </Button>
            )}
          </div>

          <div className="text-center">
            <Button size="lg" onClick={() => setStep('qa')}>
              Start task 1
            </Button>
          </div>
        </div>
      )}

      {step === 'qa' && qaContent && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">
              Task 1 of 5 · Judge the output
              <TierBadge tier={qaTier} />
            </p>
            <ActivityProgress current={1} total={5} />
            <h1 className="mt-3 text-xl font-semibold text-foreground">{qaContent.scenarioTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{qaContent.brief}</p>
          </div>

          {qaContent.visualMockup ? (
            <div className="rounded-lg border border-border bg-muted/30 p-6">
              <CrucibleDesignMockup id={qaContent.visualMockup} />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-[#0D0A14] font-mono text-sm">
              {qaContent.lines.map((line) => (
                <div key={line.line} className="flex items-start gap-3 px-3 py-1">
                  <span className="w-6 shrink-0 text-right text-white/30">{line.line}</span>
                  <span className="flex-1 whitespace-pre text-white/90">{line.text || ' '}</span>
                </div>
              ))}
            </div>
          )}

          {!firstTakeDone ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (firstTake.trim().length < 3) return
                setFirstTakeDone(true)
                posthog?.capture('crucible_first_take_written', { sessionId, tier: qaTier, qaScenarioId, length: firstTake.trim().length })
              }}
            >
              <Label htmlFor="qa-first-take">In your own words: what, if anything, would stop you shipping this?</Label>
              <Textarea
                id="qa-first-take"
                value={firstTake}
                maxLength={600}
                rows={3}
                onChange={(e) => setFirstTake(e.target.value)}
                placeholder="One or two sentences. If you'd ship it as it is, say so."
              />
              <p className="text-xs text-muted-foreground">
                You&apos;ll see a list of possible issues next. Naming the right call here, before the list, counts toward your score.
              </p>
              <Button type="submit" size="lg" className="w-full" disabled={firstTake.trim().length < 3}>
                Show the list
              </Button>
              {firstTake.trim().length < 3 && <p className="text-center text-xs text-muted-foreground">Write your take above to see the list.</p>}
            </form>
          ) : (
          <>
          <div className="rounded-lg border border-border bg-off-white p-3 text-sm">
            <span className="font-semibold text-foreground">Your take: </span>
            <span className="text-muted-foreground">{firstTake}</span>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">{qaContent.checklistPrompt}</p>
            <div className="space-y-2 rounded-lg border border-border p-3">
              {shuffledOptions.map((opt) => (
                <label key={opt.id} className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={selectedOptionIds.has(opt.id)}
                    onChange={() => toggleOption(opt.id)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Your verdict</p>
            <div className="flex flex-wrap gap-2">
              {(['SHIP', 'BLOCK', 'SHIP_WITH_CONDITIONS'] as CrucibleVerdictValue[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVerdict(v)}
                  className={cn(
                    'rounded-full border-2 px-4 py-2 text-sm font-semibold',
                    verdict === v ? 'border-brand bg-brand text-white' : 'border-border text-foreground'
                  )}
                >
                  {v === 'SHIP' ? 'Ship' : v === 'BLOCK' ? 'Block' : 'Ship with conditions'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="qa-reason">In one line, why? (optional)</Label>
            <Input
              id="qa-reason"
              value={qaReason}
              maxLength={500}
              onChange={(e) => setQaReason(e.target.value)}
              placeholder="What would happen if this shipped as it is?"
            />
          </div>

          <Button size="lg" className="w-full" disabled={isPending} onClick={submitChallenge}>
            Submit my verdict
          </Button>
          {!verdict && <p className="text-center text-xs text-muted-foreground">Pick a verdict above to submit.</p>}
          </>
          )}
        </div>
      )}

      {step === 'qa-reveal' && qaReveal && (
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">What an expert caught</p>
            <h1 className="mt-2 text-xl font-semibold text-foreground">Your call, next to theirs</h1>
          </div>
          {qaReveal.clean && (
            <p className="rounded-lg bg-brand/10 p-3 text-sm font-medium text-foreground">
              This draft was sound: nothing in it should have stopped it shipping. The right call was to ship.
            </p>
          )}
          {qaReveal.firstTake && (
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">Your take before the list: </span>“{qaReveal.firstTake}”
            </p>
          )}
          <div className="space-y-2 rounded-lg border border-border bg-white p-3">
            {qaReveal.options.map((opt) => {
              const mine = qaReveal.picked.includes(opt.id)
              const tag = opt.isDefect ? 'The real problem' : opt.isHerring ? 'Minor, not worth blocking' : null
              return (
                <div
                  key={opt.id}
                  className={cn(
                    'flex items-start gap-3 rounded-md p-2 text-sm',
                    opt.isDefect ? 'bg-brand/10' : opt.isHerring ? 'bg-orange/10' : ''
                  )}
                >
                  <span className="w-20 shrink-0 text-xs font-semibold text-muted-foreground">{mine ? 'You flagged' : 'Not flagged'}</span>
                  <span className="flex-1 text-foreground">
                    {opt.label}
                    {tag && <span className="mt-0.5 block text-xs font-semibold text-foreground/70">{tag}</span>}
                  </span>
                </div>
              )
            })}
          </div>
          <p className="text-sm text-muted-foreground">
            Your verdict: <span className="font-semibold text-foreground">{qaReveal.verdict === 'SHIP' ? 'Ship' : qaReveal.verdict === 'BLOCK' ? 'Block' : 'Ship with conditions'}</span>
          </p>
          <div className="space-y-3 rounded-lg border border-border bg-off-white p-4 text-sm">
            <p>
              <span className="font-semibold text-foreground">{qaReveal.clean ? 'Why it holds up: ' : 'Why it breaks: '}</span>
              <span className="text-muted-foreground">{qaReveal.fixExplanation}</span>
            </p>
            <p>
              <span className="font-semibold text-foreground">Why the distraction isn&apos;t a blocker: </span>
              <span className="text-muted-foreground">{qaReveal.herringExplanation}</span>
            </p>
          </div>
          <Button size="lg" className="w-full" onClick={() => setStep(qaReveal.next)}>
            {qaReveal.next === 'qa' ? 'Try the harder version' : 'Go to task 2'}
          </Button>
        </div>
      )}

      {step === 'task-feedback' && taskFeedback && (
        <div className="space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">How it went</p>
            <h1 className="mt-2 text-xl font-semibold text-foreground">{taskFeedback.title}</h1>
          </div>
          {taskFeedback.score != null && (
            <div className="rounded-lg border border-border bg-white p-4">
              <p className="text-sm text-muted-foreground">
                Graded <span className="text-lg font-bold text-foreground">{taskFeedback.score}</span>/100
              </p>
              {taskFeedback.feedback && <p className="mt-2 text-sm text-foreground">{taskFeedback.feedback}</p>}
            </div>
          )}
          {taskFeedback.ungraded && (
            <div className="rounded-lg border border-border bg-white p-4">
              <p className="text-sm text-foreground">{taskFeedback.feedback}</p>
            </div>
          )}
          {taskFeedback.aiResponse && (
            <details className="rounded-lg border border-border bg-white p-4">
              <summary className="cursor-pointer text-sm font-medium text-primary">See the real answer your follow-up got</summary>
              <p className="mt-2 whitespace-pre-line text-xs text-muted-foreground">{taskFeedback.aiResponse}</p>
            </details>
          )}
          <div className="rounded-lg border border-border bg-off-white p-4">
            <p className="text-sm font-semibold text-foreground">What a strong answer does</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {taskFeedback.strong.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {taskFeedback.note && <p className="mt-3 text-xs text-muted-foreground">{taskFeedback.note}</p>}
          </div>
          <Button size="lg" className="w-full" onClick={() => setStep(taskFeedback.next)}>
            {taskFeedback.advanced
              ? 'Try the harder version'
              : ({ dataset: 'Go to task 3', 'results-task': 'Go to task 4', fluency: 'Go to task 5' } as Partial<Record<Step, string>>)[taskFeedback.next] ?? 'Finish up'}
          </Button>
        </div>
      )}

      {step === 'prompt' && promptContent && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">
              Task 2 of 5 · Write a prompt
              <TierBadge tier={promptTier} />
            </p>
            <ActivityProgress current={2} total={5} />
            <h1 className="mt-3 text-xl font-semibold text-foreground">{promptContent.pageTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{promptContent.instructions}</p>
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-off-white p-5">
            {promptContent.pageSections.map((section, i) => {
              if (section.kind === 'heading') return <p key={i} className="text-lg font-bold text-navy">{section.text}</p>
              if (section.kind === 'button')
                return (
                  <span key={i} className="inline-block rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white">
                    {section.text}
                  </span>
                )
              if (section.kind === 'field')
                return (
                  <p key={i} className="rounded-md border border-border bg-white px-3 py-2 font-mono text-xs text-foreground">
                    {section.text}
                  </p>
                )
              return (
                <p key={i} className="text-sm text-muted-foreground">
                  {section.text}
                </p>
              )
            })}
          </div>

          <div className="space-y-2">
            <Label htmlFor="prompt-task">The prompt you&apos;d give an AI</Label>
            <Textarea id="prompt-task" value={promptText} onChange={(e) => setPromptText(e.target.value)} rows={5} />
          </div>

          {sessionId && <CrucibleAiWorkspace key={`prompt-${promptTier}`} sessionId={sessionId} task="prompt" />}

          <Button size="lg" className="w-full" disabled={isPending} onClick={submitPromptTask}>
            Continue
          </Button>
        </div>
      )}

      {step === 'dataset' && datasetContent && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">
              Task 3 of 5 · Analyze a dataset
              <TierBadge tier={datasetTier} />
            </p>
            <ActivityProgress current={3} total={5} />
            <h1 className="mt-3 text-xl font-semibold text-foreground">Make the call</h1>
            <p className="mt-2 text-sm text-muted-foreground">{datasetContent.businessContext}</p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">{datasetContent.datasetDescription}</p>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-off-white">
                  <tr>
                    {datasetContent.columns.map((col) => (
                      <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold text-foreground">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {datasetContent.rows.map((row, i) => (
                    <tr key={i} className="border-t border-border">
                      {row.map((cell, j) => (
                        <td key={j} className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="dataset-task">{datasetContent.instructions}</Label>
            <Textarea id="dataset-task" value={analysisText} onChange={(e) => setAnalysisText(e.target.value)} rows={5} />
          </div>

          {sessionId && <CrucibleAiWorkspace key={`dataset-${datasetTier}`} sessionId={sessionId} task="dataset" />}

          <Button size="lg" className="w-full" disabled={isPending} onClick={submitDatasetTask}>
            Continue
          </Button>
        </div>
      )}

      {step === 'results-task' && resultsContent && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">Task 4 of 5 · Read the results</p>
            <ActivityProgress current={4} total={5} />
            <h1 className="mt-3 text-xl font-semibold text-foreground">Trust the result?</h1>
            <p className="mt-2 text-sm text-muted-foreground">{resultsContent.businessContext}</p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">{resultsContent.datasetDescription}</p>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-off-white">
                  <tr>
                    {resultsContent.columns.map((col) => (
                      <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold text-foreground">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resultsContent.rows.map((row, i) => (
                    <tr key={i} className="border-t border-border">
                      {row.map((cell, j) => (
                        <td key={j} className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="results-task">{resultsContent.instructions}</Label>
            <Textarea id="results-task" value={resultsText} onChange={(e) => setResultsText(e.target.value)} rows={5} />
          </div>

          {sessionId && <CrucibleAiWorkspace key="results" sessionId={sessionId} task="results" />}

          <Button size="lg" className="w-full" disabled={isPending} onClick={submitResultsTask}>
            Continue
          </Button>
        </div>
      )}

      {step === 'fluency' && fluencyContent && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">Task 5 of 5 · Get a better answer</p>
            <ActivityProgress current={5} total={5} />
            <h1 className="mt-3 text-xl font-semibold text-foreground">Push it further</h1>
            <p className="mt-2 text-sm text-muted-foreground">{fluencyContent.businessContext}</p>
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-off-white p-4">
            <div className="ml-auto max-w-[85%] rounded-lg rounded-tr-none bg-brand px-3 py-2 text-sm text-white">
              {fluencyContent.originalQuestion}
            </div>
            <div className="mr-auto max-w-[85%] rounded-lg rounded-tl-none border border-border bg-white px-3 py-2 text-sm whitespace-pre-line text-foreground">
              {fluencyContent.genericResponse}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fluency-task">{fluencyContent.instructions}</Label>
            <Textarea
              id="fluency-task"
              value={fluencyPromptText}
              onChange={(e) => setFluencyPromptText(e.target.value)}
              rows={4}
            />
          </div>

          <Button size="lg" className="w-full" disabled={isPending} onClick={submitFluencyTask}>
            {isPending ? 'Getting a real response…' : 'Send follow-up'}
          </Button>
        </div>
      )}

      {step === 'tools' && (
        <div className="space-y-5">
          <h1 className="text-xl font-semibold text-foreground">What did you use?</h1>
          <p className="text-sm text-muted-foreground">This earns points, not penalties.</p>
          <div className="flex flex-wrap gap-2">
            {AI_TOOL_OPTIONS.map((tool) => (
              <button
                key={tool}
                type="button"
                onClick={() => toggleTool(tool)}
                className={cn(
                  'rounded-full border-2 px-4 py-2 text-sm font-medium',
                  aiTools.includes(tool) ? 'border-brand bg-brand text-white' : 'border-border text-foreground'
                )}
              >
                {tool}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="best-move">What was your best prompt or move?</Label>
            <Textarea id="best-move" value={bestMove} onChange={(e) => setBestMove(e.target.value)} rows={3} />
          </div>
          <Button size="lg" className="w-full" disabled={isPending} onClick={submitTools}>
            Continue
          </Button>
        </div>
      )}

      {step === 'resume' && (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-semibold text-foreground">One optional thing.</h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Upload your resume if you want it shared with real employers when you do well — it never touches your
            score either way. English majors, philosophy majors, self-taught: especially you.
          </p>
          <form
            className="mx-auto max-w-sm space-y-3 text-left"
            onSubmit={(e) => {
              e.preventDefault()
              const input = (e.currentTarget.elements.namedItem('file') as HTMLInputElement) ?? null
              submitResume(input?.files?.[0] ?? null, resumeShareConsent)
            }}
          >
            <FileInput name="file" kind="resume" accept=".pdf,.docx" aria-label="Your resume (PDF or Word, up to 4 MB)" required />
            <p className="text-xs text-muted-foreground">PDF or Word (.docx), up to 4 MB.</p>
            <label className="flex items-start gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={resumeShareConsent}
                onChange={(e) => setResumeShareConsent(e.target.checked)}
              />
              Share this resume with real employers hiring on noexperienceneeded.ai
            </label>
            {resumeShareConsent && <CrucibleShareDetails value={shareDetails} onChange={setShareDetails} />}
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={isPending || !resumeShareConsent}>
                Upload resume
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                disabled={isPending}
                onClick={() => submitResume(null, false)}
              >
                Skip — show my results
              </Button>
            </div>
            {!resumeShareConsent && (
              <p className="text-xs text-muted-foreground">Check the box above to enable uploading.</p>
            )}
          </form>
        </div>
      )}

      {step === 'leaderboard-name' && (
        <div className="space-y-4 text-center">
          <h1 className="text-xl font-semibold text-foreground">One more optional thing.</h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            You&apos;re automatically on the leaderboard for your track — want your name shown, or stay
            anonymous? Either way, your score counts.
          </p>
          <form
            className="mx-auto max-w-sm space-y-3 text-left"
            onSubmit={(e) => {
              e.preventDefault()
              const input = e.currentTarget.elements.namedItem('leaderboardName') as HTMLInputElement
              submitLeaderboardName(input.value)
            }}
          >
            <Input name="leaderboardName" type="text" placeholder="Your name (optional)" maxLength={80} />
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={isPending}>
                Show my results
              </Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Leave it blank to stay anonymous — you&apos;ll still show up on the leaderboard by rank.
            </p>
          </form>
        </div>
      )}

      {step === 'results' && result && qaContent && (
        <div className="space-y-6">
          <div className="text-center">
            <p className="text-sm font-medium text-muted-foreground">Your score</p>
            <p className="text-5xl font-bold text-foreground">{result.score}</p>
            <p className="mt-1 text-lg font-semibold text-brand">{result.band}</p>
            {result.ungradedParts > 0 && (
              <p className="mx-auto mt-2 max-w-md text-xs text-muted-foreground">
                {result.ungradedParts === 1 ? 'One part' : `${result.ungradedParts} parts`} couldn&apos;t be graded yet, so this
                score counts the other parts only. We&apos;re grading {result.ungradedParts === 1 ? 'it' : 'them'} again now and
                will email you if your score changes.
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-4 rounded-lg border border-border bg-off-white p-3 text-center text-xs">
            <span className="text-muted-foreground">
              Judgment: <span className="font-semibold text-foreground">{TIER_LABEL[result.tiersReached.qa]}</span>
            </span>
            <span className="text-muted-foreground">
              Prompting: <span className="font-semibold text-foreground">{TIER_LABEL[result.tiersReached.prompt]}</span>
            </span>
            <span className="text-muted-foreground">
              Data: <span className="font-semibold text-foreground">{TIER_LABEL[result.tiersReached.dataset]}</span>
            </span>
          </div>

          <div className="space-y-4 rounded-lg border border-border p-4">
            <div>
              <p className="text-sm font-semibold text-foreground">Task 1 · What actually broke</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.fixExplanation}</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Why the distraction wasn&apos;t worth blocking on</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.herringExplanation}</p>
            </div>
            <div className="border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">Task 2 · Your prompt</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.promptFeedback}</p>
            </div>
            <div className="border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">Task 3 · Your analysis</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.datasetFeedback}</p>
            </div>
            <div className="border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">Task 4 · Your call</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.resultsFeedback}</p>
            </div>
            <div className="border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">Task 5 · Get a better answer</p>
              <p className="mt-1 text-sm text-muted-foreground">{result.fluencyFeedback}</p>
              {result.fluencyResponse && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-primary underline underline-offset-4">
                    See the real response your follow-up got
                  </summary>
                  <p className="mt-2 rounded-lg border border-border bg-off-white p-3 text-xs whitespace-pre-line text-muted-foreground">
                    {result.fluencyResponse}
                  </p>
                </details>
              )}
            </div>
          </div>

          {sessionId && <CrucibleResultExtras sessionId={sessionId} result={result} hasEmail={!!email.trim()} />}

          {result.branch === 'PASS' ? (
            <div className="space-y-3 rounded-lg border-2 border-brand bg-brand/5 p-5 text-center">
              <p className="font-semibold text-foreground">You caught it. Most people don&apos;t.</p>
              <p className="text-sm text-muted-foreground">
                We&apos;re building a longer assessment on real work in your field, with a report you can send to
                employers as a verified work sample: the interview, before the interview. It isn&apos;t open yet. Join
                the waitlist and we&apos;ll email you when it is.
              </p>
              {!email.trim() && !skipEmail ? (
                <Input placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="mx-auto max-w-xs" />
              ) : null}
              <Button disabled={isPending || (!email.trim() && !skipEmail)} onClick={() => submitInterest('FULL')}>
                Join the full assessment waitlist
              </Button>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border-2 border-orange bg-orange/5 p-5 text-center">
              <p className="font-semibold text-foreground">The glitch shipped.</p>
              <p className="text-sm text-muted-foreground">
                This is learnable. The lesson is built on your own answers: what you missed, why, and how to catch it
                next time. About 20 minutes. Finish it and you can retake the challenge right away.
              </p>
              <Button disabled={isPending} onClick={() => submitInterest('LESSON')}>
                Start the lesson
              </Button>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-4 text-sm">
            {result.branch === 'PASS' ? (
              <button type="button" className="text-primary underline underline-offset-4" onClick={() => submitInterest('LESSON')}>
                Take the lesson too
              </button>
            ) : (
              // Gated to 24h server-side (build spec §3/§5) — within a live
              // browser session that's always still in the future, so this
              // is informational, not a live button. retryCrucibleChallenge
              // stays available for whatever surface calls it after the
              // real wait (e.g. a reminder email) has actually elapsed.
              <span className="text-muted-foreground">Retake it in 24 hours, or right after the lesson</span>
            )}
            <Link href="/noexperience/weekly" className="text-primary underline underline-offset-4">
              This week&apos;s challenge
            </Link>
            <Link
              href={jobIntent ? `/noexperience/leaderboard?track=${jobIntent}` : '/noexperience/leaderboard'}
              className="text-primary underline underline-offset-4"
            >
              See the leaderboard
            </Link>
{sessionId && <CrucibleEmployedReport sessionId={sessionId} />}
                        <Link href="/noexperience" className="text-muted-foreground underline underline-offset-4">
              Back to noexperienceneeded.ai
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
