'use client'

import Link from 'next/link'
import { useState } from 'react'
import { AfterLayoffForm } from '@/components/marketing/AfterLayoffForm'
import { SECONDARY_ACTION } from '@/components/ui/secondary-action'
import { rememberState, useVisitorState } from '@/lib/capture/visitor-state'
import type { UnemploymentState } from '@/lib/marketing/unemployment-start'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

const ANSWERS = [
  { key: 'ui-not-filed', label: 'Not yet' },
  { key: 'ui-filed', label: 'Yes' },
  { key: 'ui-unsure', label: 'Not sure I qualify' },
] as const
type AnswerKey = (typeof ANSWERS)[number]['key']

const ADVICE: Record<AnswerKey, { title: string; body: string }> = {
  'ui-not-filed': { title: 'File this week.', body: 'Benefits usually start from the week you file, not from your last day, so waiting can cost you money.' },
  'ui-filed': { title: 'Good. Now keep it coming.', body: 'Certify on your state’s schedule, and write down every job contact you make. The state can ask to see them.' },
  'ui-unsure': { title: 'File anyway. The state decides.', body: 'If you were laid off, you usually qualify. If you were fired, you often still can, unless it was for misconduct.' },
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`

/**
 * "Have you filed for unemployment?" on /after-a-layoff, below the fold: what their state pays, the next step for their answer, and
 * their first-week plan by email for anyone who wants it. The email is optional and nothing on the page waits for it.
 */
export function UnemploymentStart({ states }: { states: UnemploymentState[] }) {
  const visitor = useVisitorState()
  const [picked, setPicked] = useState<string | null>(null)
  const [answer, setAnswer] = useState<AnswerKey | null>(null)
  const code = picked ?? visitor.state ?? ''
  const state = states.find((s) => s.code === code) ?? null
  const advice = answer ? ADVICE[answer] : null

  return (
    <section aria-labelledby="ui-question" className="mx-auto max-w-3xl">
        <h2 id="ui-question" className="font-display text-2xl leading-snug font-semibold text-ink sm:text-3xl">Have you filed for unemployment?</h2>
        <label className="mt-5 block text-sm font-semibold text-ink">
          State you worked in
          <select
            value={code}
            onChange={(e) => {
              setPicked(e.target.value)
              rememberState(e.target.value)
              posthog.capture('after_a_layoff_state_picked', { state: e.target.value })
            }}
            className="mt-1 h-12 w-full rounded-lg border border-border bg-white px-3 text-base font-normal text-ink"
          >
            <option value="">Choose a state</option>
            {states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        <p aria-live="polite" className="mt-3 text-base text-ink">
          {!state ? 'Choose your state to see what it pays.' : state.maxWeekly == null ? `Check with ${state.agency ?? 'the state'} for the weekly amount.` : (
            <>{state.name} pays <strong>up to {usd(state.maxWeekly)} a week</strong>{state.maxWeeks != null ? `, for up to ${state.maxWeeks} weeks` : ''}.</>
          )}
        </p>
        <div role="group" aria-labelledby="ui-question" className="mt-5 flex flex-wrap gap-2">
          {ANSWERS.map((a) => (
            <button
              key={a.key}
              type="button"
              aria-pressed={answer === a.key}
              onClick={() => {
                setAnswer(a.key)
                posthog.capture('after_a_layoff_unemployment_answered', { answer: a.key, state: code || null, stateDetected: !picked && visitor.detected })
              }}
              className={cn('h-12 rounded-full border px-5 text-base font-semibold', answer === a.key ? 'border-navy bg-navy text-white' : 'border-navy/30 bg-white text-ink hover:border-navy')}
            >
              {a.label}
            </button>
          ))}
        </div>
        {advice && (
          <div role="status" className="mt-5 rounded-2xl bg-white p-5">
            <p className="text-lg font-semibold text-ink">{advice.title}</p>
            <p className="mt-1 text-base leading-relaxed text-muted-foreground">{advice.body}</p>
            {state && (
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                {answer !== 'ui-filed' && state.fileUrl && (
                  <a href={state.fileUrl} target="_blank" rel="noopener noreferrer" onClick={() => posthog.capture('after_a_layoff_file_clicked', { state: code, answer })} className={SECONDARY_ACTION}>
                    File in {state.name}
                  </a>
                )}
                <Link href={`/unemployment-benefits/${state.slug}`} target="_blank" className="text-base font-semibold text-brand underline underline-offset-4">
                  {state.name} rules
                </Link>
              </div>
            )}
          </div>
        )}
        <div className="mt-8 border-t border-navy/15 pt-6">
          <p className="mb-3 text-base font-semibold text-ink">Want your first week as a plan? We can email it to you.</p>
          {/* A state we only guessed from their connection is not sent: it counts once they pick it or answer the question. */}
          <AfterLayoffForm unemployment={{ answerKey: answer ?? '', homeState: picked || answer ? code : '' }} />
        </div>
    </section>
  )
}
