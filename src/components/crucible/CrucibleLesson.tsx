'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { usePostHog } from '@/lib/posthog/client'
import { completeCrucibleLesson, markCrucibleLessonStep, retryCrucibleChallenge } from '@/app/noexperience/actions'
import { CrucibleDesignMockup } from '@/components/crucible/CrucibleDesignMockup'
import type { CrucibleVariantContent } from '@/lib/crucible/variants'
import type { CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import { MECHANISM_LESSON, MODEL_FOLLOW_UP, NUMBER_TRAPS, PROMPT_TECHNIQUES, REVIEW_HABIT } from '@/lib/crucible/lesson-content'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'

export interface CrucibleLessonData {
  sessionId: string
  branch: 'PASS' | 'GROWTH'
  score: number
  scenario: CrucibleVariantContent
  picked: string[]
  verdict: CrucibleVerdictValue | null
  reason: string | null
  caught: boolean
  overblocked: boolean
  promptFeedback: string | null
  datasetFeedback: string | null
  resultsFeedback: string | null
  fluencySubmission: string | null
  fluencyFeedback: string | null
  drills: CrucibleVariantContent[]
  alreadyCompleted: boolean
}

const STEPS = ['your-call', 'habit', 'drill-1', 'drill-2', 'prompting', 'numbers', 'interview', 'done'] as const
type LessonStep = (typeof STEPS)[number]
const STEP_TITLE: Record<LessonStep, string> = {
  'your-call': 'Your call, unpacked',
  habit: 'The review habit',
  'drill-1': 'Practice 1',
  'drill-2': 'Practice 2',
  prompting: 'Driving the AI',
  numbers: 'Reading numbers',
  interview: 'Say it in an interview',
  done: 'Done',
}
const VERDICT_WORD = { SHIP: 'Ship', BLOCK: 'Block', SHIP_WITH_CONDITIONS: 'Ship with conditions' } as const

function Artifact({ content }: { content: CrucibleVariantContent }) {
  if (content.visualMockup) {
    return (
      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <CrucibleDesignMockup id={content.visualMockup} />
      </div>
    )
  }
  return (
    <div className="max-h-72 overflow-auto rounded-lg border border-border bg-[#0D0A14] font-mono text-xs">
      {content.lines.map((line) => (
        <div key={line.line} className="flex items-start gap-3 px-3 py-0.5">
          <span className="w-6 shrink-0 text-right text-white/30">{line.line}</span>
          <span className="flex-1 whitespace-pre text-white/90">{line.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

function Drill({ content, onDone }: { content: CrucibleVariantContent; onDone: (caught: boolean) => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [checked, setChecked] = useState(false)
  const defect = content.checklistOptions.find((o) => o.isDefect)!
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{content.brief}</p>
      <Artifact content={content} />
      <p className="text-sm font-medium text-foreground">{content.checklistPrompt}</p>
      <div className="space-y-2 rounded-lg border border-border bg-white p-3">
        {content.checklistOptions.map((o) => (
          <label
            key={o.id}
            className={cn(
              'flex items-start gap-2 rounded-md p-1 text-sm text-foreground',
              checked && o.isDefect && 'bg-brand/10',
              checked && o.isHerring && 'bg-orange/10'
            )}
          >
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={checked}
              checked={picked.has(o.id)}
              onChange={() =>
                setPicked((p) => {
                  const n = new Set(p)
                  if (n.has(o.id)) n.delete(o.id)
                  else n.add(o.id)
                  return n
                })
              }
            />
            <span>
              {o.label}
              {checked && o.isDefect && <span className="block text-xs font-semibold text-foreground/70">The real problem</span>}
              {checked && o.isHerring && <span className="block text-xs font-semibold text-foreground/70">Minor, not worth blocking</span>}
            </span>
          </label>
        ))}
      </div>
      {checked ? (
        <div className="space-y-2 rounded-lg border border-border bg-off-white p-4 text-sm">
          <p className="font-semibold text-foreground">{picked.has(defect.id) ? 'You caught it.' : 'This one slipped through.'}</p>
          <p className="text-muted-foreground">{content.fixExplanation}</p>
          <p className="text-muted-foreground">{content.herringExplanation}</p>
        </div>
      ) : (
        <Button
          variant="outline"
          onClick={() => {
            setChecked(true)
            onDone(picked.has(defect.id))
          }}
        >
          Check my answer
        </Button>
      )}
    </div>
  )
}

export function CrucibleLesson({ data }: { data: CrucibleLessonData }) {
  const posthog = usePostHog()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [step, setStep] = useState<LessonStep>(data.alreadyCompleted ? 'done' : 'your-call')
  const [drillDone, setDrillDone] = useState<Record<string, boolean>>({})
  const [rewrite, setRewrite] = useState('')
  const [showModel, setShowModel] = useState(false)
  const [trapAnswers, setTrapAnswers] = useState<Record<number, number>>({})
  const [completed, setCompleted] = useState(data.alreadyCompleted)
  const [error, setError] = useState<string | null>(null)
  const index = STEPS.indexOf(step)

  useEffect(() => {
    posthog?.capture('crucible_lesson_step_viewed', { sessionId: data.sessionId, step, branch: data.branch })
    if (step !== 'done') markCrucibleLessonStep(data.sessionId, step).catch(() => {})
  }, [posthog, step, data.sessionId, data.branch])

  // A clean draft has no defect: the lesson is then about confirming that a draft is sound.
  const defect = data.scenario.checklistOptions.find((o) => o.isDefect) ?? null
  const herring = data.scenario.checklistOptions.find((o) => o.isHerring)!
  const mech = defect
    ? MECHANISM_LESSON[defect.mechanism]
    : {
        name: 'Nothing was wrong',
        how: 'Some AI drafts are right. Checking each claim against the draft itself, and then shipping, is as much a part of reviewing as catching a mistake: blocking sound work costs a day and teaches people to stop asking you.',
        questions: ['Does the draft itself answer this concern (a line, a number, a filter)?', 'If I block, what exactly would I ask them to change?'],
      }

  function next() {
    const n = STEPS[index + 1]
    if (n === 'done') {
      setError(null)
      startTransition(async () => {
        try {
          await completeCrucibleLesson(data.sessionId)
          setCompleted(true)
          posthog?.capture('crucible_lesson_completed', { sessionId: data.sessionId, branch: data.branch, score: data.score })
          setStep('done')
        } catch {
          setError("We couldn't save your progress. Try again.")
        }
      })
      return
    }
    setStep(n)
    window.scrollTo({ top: 0 })
  }

  function retry() {
    setError(null)
    startTransition(async () => {
      try {
        await retryCrucibleChallenge(data.sessionId)
        posthog?.capture('crucible_retry_started', { sessionId: data.sessionId, from: 'lesson' })
        router.push('/noexperience/test')
      } catch (e) {
        setError(e instanceof Error ? e.message : "We couldn't start a new attempt. Try again.")
      }
    })
  }

  const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
  const interviewScript = defect
    ? `I took a work-sample challenge where an AI had already done the work and my job was to judge it. In "${data.scenario.scenarioTitle}", the problem that mattered was this: ${lower(defect.label)}. I ${data.caught ? 'caught it and' : 'learned to catch it, and now I'} ask first who gets hurt if something ships as it is. There was also a smaller issue (${lower(herring.label)}) that I'd note but not block on. That's how I'd use AI here: let it do the first draft fast, and spend my time on the one thing that could go wrong.`
    : `I took a work-sample challenge where an AI had already done the work and my job was to judge it. In "${data.scenario.scenarioTitle}", the draft was actually sound: every concern on the list was answered by the draft itself. I ${data.caught ? 'checked each one and shipped it' : 'learned to check each concern against the draft before blocking'}, and noted a small issue (${lower(herring.label)}) without holding it up. That's how I'd use AI here: check the work properly, and when it's right, say so and move.`

  const canContinue =
    step === 'drill-1' ? drillDone['1'] !== undefined : step === 'drill-2' ? drillDone['2'] !== undefined : step === 'numbers' ? Object.keys(trapAnswers).length === NUMBER_TRAPS.length : true

  return (
    <div className={cn('mx-auto w-full max-w-3xl space-y-6 px-6 py-10', isPending && 'cursor-wait [&_*]:cursor-wait')}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">
          The lesson · {step === 'done' ? 'finished' : `part ${index + 1} of ${STEPS.length - 1}`} · {STEP_TITLE[step]}
        </p>
        <div className="mt-1.5 flex gap-1" role="progressbar" aria-valuenow={index + 1} aria-valuemin={1} aria-valuemax={STEPS.length}>
          {STEPS.map((s, i) => (
            <div key={s} className={cn('h-1 flex-1 rounded-full', i <= index ? 'bg-brand' : 'bg-border')} />
          ))}
        </div>
      </div>

      {step === 'your-call' && (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-foreground">{data.scenario.scenarioTitle}</h1>
          <Artifact content={data.scenario} />
          <div className="space-y-2 rounded-lg border border-border bg-white p-4 text-sm">
            <p>
              <span className="font-semibold text-foreground">You said: </span>
              <span className="text-muted-foreground">{data.verdict ? VERDICT_WORD[data.verdict] : 'No verdict'}</span>
              {data.reason && <span className="text-muted-foreground"> · “{data.reason}”</span>}
            </p>
            {defect ? (
              <p>
                <span className="font-semibold text-foreground">The real problem: </span>
                <span className="text-muted-foreground">{defect.label}</span>{' '}
                <span className="text-xs font-semibold">{data.picked.includes(defect.id) ? '(you flagged it)' : '(you didn’t flag it)'}</span>
              </p>
            ) : (
              <p>
                <span className="font-semibold text-foreground">The right call: </span>
                <span className="text-muted-foreground">ship it. Nothing in this draft should have stopped it.</span>{' '}
                <span className="text-xs font-semibold">{data.caught ? '(you got this right)' : '(you raised a problem that wasn’t there)'}</span>
              </p>
            )}
            <p className="text-muted-foreground">{data.scenario.fixExplanation}</p>
            <p>
              <span className="font-semibold text-foreground">The distraction: </span>
              <span className="text-muted-foreground">{herring.label}</span>
              {data.overblocked && <span className="text-xs font-semibold"> (it drove your block)</span>}
            </p>
            <p className="text-muted-foreground">{data.scenario.herringExplanation}</p>
          </div>
          <div className="rounded-lg border-2 border-brand/30 bg-brand/5 p-4 text-sm">
            <p className="font-semibold text-foreground">{defect ? `This kind of mistake: ${mech.name.toLowerCase()}` : 'Knowing when a draft is right'}</p>
            <p className="mt-1 text-muted-foreground">{mech.how}</p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ask next time</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              {mech.questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {step === 'habit' && (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-foreground">Four questions before anything ships</h1>
          <p className="text-sm text-muted-foreground">
            Every judging task in the challenge, and most real reviews of AI work, come down to these. Ask them in order.
          </p>
          <ol className="space-y-3">
            {REVIEW_HABIT.map((h, i) => (
              <li key={h.q} className="rounded-lg border border-border bg-white p-4">
                <p className="text-sm font-semibold text-foreground">
                  {i + 1}. {h.q}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{h.why}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {(step === 'drill-1' || step === 'drill-2') && (
        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-foreground">{data.drills[step === 'drill-1' ? 0 : 1].scenarioTitle}</h1>
          <p className="text-xs text-muted-foreground">Practice only, from another field: the same mistakes show up everywhere. Use the four questions.</p>
          <Drill
            key={step}
            content={data.drills[step === 'drill-1' ? 0 : 1]}
            onDone={(caught) => {
              setDrillDone((d) => ({ ...d, [step === 'drill-1' ? '1' : '2']: caught }))
              posthog?.capture('crucible_lesson_drill_answered', { sessionId: data.sessionId, drill: step, caught })
            }}
          />
        </div>
      )}

      {step === 'prompting' && (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-foreground">Getting a better answer out of an AI</h1>
          {data.fluencySubmission && (
            <div className="rounded-lg border border-border bg-white p-4 text-sm">
              <p className="font-semibold text-foreground">Your follow-up in task 5</p>
              <p className="mt-1 whitespace-pre-line text-muted-foreground">{data.fluencySubmission}</p>
              {data.fluencyFeedback && <p className="mt-2 text-xs text-muted-foreground">{data.fluencyFeedback}</p>}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {PROMPT_TECHNIQUES.map((t) => (
              <div key={t.name} className="rounded-lg border border-border bg-white p-4">
                <p className="text-sm font-semibold text-foreground">{t.name}</p>
                <p className="mt-1 text-xs italic text-muted-foreground">“{t.example}”</p>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <label htmlFor="lesson-rewrite" className="text-sm font-medium text-foreground">
              Rewrite your follow-up using at least two of these (practice, not graded)
            </label>
            <Textarea id="lesson-rewrite" rows={4} value={rewrite} onChange={(e) => setRewrite(e.target.value)} />
            {showModel ? (
              <div className="rounded-lg bg-off-white p-3 text-sm">
                <p className="font-semibold text-foreground">One strong version</p>
                <p className="mt-1 text-muted-foreground">{MODEL_FOLLOW_UP}</p>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowModel(true)
                  posthog?.capture('crucible_lesson_rewrite_compared', { sessionId: data.sessionId, wrote: rewrite.trim().length > 0 })
                }}
              >
                Compare with a strong version
              </Button>
            )}
          </div>
          {data.promptFeedback && (
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold">On your task 2 prompt: </span>
              {data.promptFeedback}
            </p>
          )}
        </div>
      )}

      {step === 'numbers' && (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-foreground">Three traps in every set of numbers</h1>
          {NUMBER_TRAPS.map((t, i) => (
            <div key={t.name} className="space-y-2 rounded-lg border border-border bg-white p-4">
              <p className="text-sm font-semibold text-foreground">{t.name}</p>
              <p className="text-sm text-muted-foreground">{t.explain}</p>
              <p className="text-sm text-foreground">{t.question}</p>
              <div className="flex flex-wrap gap-2">
                {t.options.map((o, j) => {
                  const chosen = trapAnswers[i] === j
                  const answered = trapAnswers[i] !== undefined
                  return (
                    <button
                      key={o}
                      type="button"
                      disabled={answered}
                      onClick={() => {
                        setTrapAnswers((a) => ({ ...a, [i]: j }))
                        posthog?.capture('crucible_lesson_trap_answered', { sessionId: data.sessionId, trap: t.name, correct: j === t.answer })
                      }}
                      className={cn(
                        'rounded-full border-2 px-4 py-2 text-left text-sm',
                        answered && j === t.answer ? 'border-brand bg-brand/10 font-semibold' : chosen ? 'border-orange bg-orange/10' : 'border-border'
                      )}
                    >
                      {o}
                    </button>
                  )
                })}
              </div>
              {trapAnswers[i] !== undefined && (
                <p className="text-xs font-semibold text-foreground">{trapAnswers[i] === t.answer ? 'Right.' : 'Not quite: the highlighted answer is the careful one.'}</p>
              )}
            </div>
          ))}
          {(data.datasetFeedback || data.resultsFeedback) && (
            <div className="rounded-lg bg-off-white p-3 text-xs text-muted-foreground">
              {data.datasetFeedback && (
                <p>
                  <span className="font-semibold">On your task 3 analysis: </span>
                  {data.datasetFeedback}
                </p>
              )}
              {data.resultsFeedback && (
                <p className="mt-1">
                  <span className="font-semibold">On your task 4 call: </span>
                  {data.resultsFeedback}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 'interview' && (
        <div className="space-y-4">
          <h1 className="text-xl font-semibold text-foreground">Turn this into an interview answer</h1>
          <p className="text-sm text-muted-foreground">
            &quot;Tell me about a time you used AI&quot; is now a standard question. Here is an answer built from your own
            attempt. Make it yours: say it out loud and change any word that isn&apos;t how you talk.
          </p>
          <div className="rounded-lg border border-border bg-white p-4 text-sm text-foreground">{interviewScript}</div>
          <CopyButton text={interviewScript} label="Copy the interview answer" onCopy={() => posthog?.capture('crucible_lesson_script_copied', { sessionId: data.sessionId })} />
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4 text-center">
          <h1 className="text-2xl font-semibold text-foreground">You finished the lesson.</h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            It&apos;s on your record as work-ethic evidence. You can retake the challenge now with new scenarios in your
            field.
          </p>
          {completed && (
            <Button size="lg" disabled={isPending} onClick={retry}>
              Retake the challenge
            </Button>
          )}
          <p>
            <Link href="/noexperience/test" className="text-sm text-primary underline underline-offset-4">
              Back to my results
            </Link>
          </p>
        </div>
      )}

      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {step !== 'done' && (
        <div className="space-y-2">
          <Button size="lg" className="w-full" disabled={isPending || !canContinue} onClick={next}>
            {STEPS[index + 1] === 'done' ? 'Finish the lesson' : `Next: ${STEP_TITLE[STEPS[index + 1]].toLowerCase()}`}
          </Button>
          {!canContinue && (
            <p className="text-center text-xs text-muted-foreground">
              {step === 'numbers' ? 'Answer all three questions to continue.' : 'Check your answer to continue.'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
