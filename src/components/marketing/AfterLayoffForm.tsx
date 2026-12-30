'use client'

import { useActionState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { submitJourneyLead, type JourneyState } from '@/lib/leads/actions'
import { AFTER_LAYOFF_UNTAGGED, afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { cn } from '@/lib/utils'

const SITUATION = 'laid-off'

const noSubscribe = () => () => {}

/** Emails the first-week plan; it is not a sign-up. `unemployment`: the answer to the question beside the form, sent with the email (empty when not answered). */
export function AfterLayoffForm({ className, unemployment }: { className?: string; unemployment?: { answerKey: string; homeState: string } }) {
  // Read from the address rather than useSearchParams, so the form is in the page's HTML and does not pop in after it loads.
  const query = useSyncExternalStore(noSubscribe, () => window.location.search, () => null)
  const source = query === null ? AFTER_LAYOFF_UNTAGGED : afterLayoffSource(new URLSearchParams(query).get('utm_source'))
  const [state, action, pending] = useActionState<JourneyState, FormData>(submitJourneyLead, undefined)

  if (state?.done) {
    return (
      <p role="status" className="rounded-2xl bg-white p-5 text-base font-semibold text-ink">
        {state.capped ? 'We saved your email, but today’s plan emails are used up, so yours has not gone out.' : `Your plan is on its way to ${state.email ?? 'you'}. If it is not there in a few minutes, check spam.`}
      </p>
    )
  }

  return (
    <form
      action={action}
      noValidate
      className={cn('flex flex-col gap-3 sm:flex-row sm:flex-wrap', className, pending && 'cursor-wait')}
    >
      <input type="hidden" name="situation" value={SITUATION} />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="answerKey" value={unemployment?.answerKey ?? ''} />
      <input type="hidden" name="homeState" value={unemployment?.homeState ?? ''} />
      <div className="hidden" aria-hidden>
        <label htmlFor="fired-website">Website</label>
        <input id="fired-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <label className="sr-only" htmlFor="fired-email">Email address</label>
      <input
        id="fired-email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        defaultValue={state?.email}
        placeholder="you@example.com"
        aria-invalid={state?.error ? true : undefined}
        className="h-14 min-w-0 rounded-full border border-border bg-white px-6 text-lg text-ink sm:flex-1"
      />
      <Button type="submit" size="lg" disabled={pending} className="h-14 shrink-0 rounded-full bg-navy px-8 text-lg font-semibold text-white hover:bg-navy/90">
        {pending ? 'Sending…' : 'Email my plan'}
      </Button>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-white px-4 py-3 text-sm font-medium text-destructive sm:basis-full">
          {state.error}
        </p>
      )}
    </form>
  )
}
