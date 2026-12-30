'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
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
 * The top of /after-a-layoff: the headline (children) and the email form, with the unemployment question beside it. The question is
 * optional and answers on the spot; an answer travels with the email, so the first-week plan is written for it.
 */
export function AfterLayoffStart({ states, children }: { states: UnemploymentState[]; children: ReactNode }) {
  const visitor = useVisitorState()
  const [picked, setPicked] = useState<string | null>(null)
  const [answer, setAnswer] = useState<AnswerKey | null>(null)
  const code = picked ?? visitor.state ?? ''
  const state = states.find((s) => s.code === code) ?? null
  const advice = answer ? ADVICE[answer] : null

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-14 [&>*]:min-w-0">
      <div>
        {children}
        <div className="mt-6 rounded-3xl bg-navy p-6 text-white shadow-xl sm:p-8">
          <p className="text-2xl font-semibold tracking-tight">Start your free account</p>
          <p className="mt-1 mb-5 text-base text-white/85">Enter your email. We set you up now and send your first-week plan.</p>
          {/* A state we only guessed from their connection is not sent: it counts once they pick it or answer the question. */}
          <AfterLayoffForm unemployment={{ answerKey: answer ?? '', homeState: picked || answer ? code : '' }} />
          <p className="mt-4 text-sm text-white/85">Free for Members, always. No résumé needed.</p>
        </div>
      </div>

      <section aria-labelledby="ui-question" className="rounded-3xl bg-tint-sky p-6 sm:p-8">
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
      </section>
    </div>
  )
}
