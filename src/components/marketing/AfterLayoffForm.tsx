'use client'

import { useActionState, useEffect, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { submitJourneyLead, type JourneyState } from '@/lib/leads/actions'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

const SITUATION = 'laid-off'

// The owner shares this page on LinkedIn, so a lead with no tag is "after-a-layoff:li" (owner decision, 2026-11-09). A link with ?utm_source=<tag> keeps that tag instead.
function sourceFrom(utm: string | null): string {
  const tag = (utm ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
  return `after-a-layoff:${tag || 'li'}`
}

const noSubscribe = () => () => {}

/** `unemployment`: the answer to the question beside the form, sent with the email (empty when not answered). */
export function AfterLayoffForm({ className, unemployment }: { className?: string; unemployment?: { answerKey: string; homeState: string } }) {
  const router = useRouter()
  // Read from the address rather than useSearchParams, so the form is in the page's HTML and does not pop in after it loads.
  const query = useSyncExternalStore(noSubscribe, () => window.location.search, () => '')
  const source = sourceFrom(new URLSearchParams(query).get('utm_source'))
  const [state, action, pending] = useActionState<JourneyState, FormData>(submitJourneyLead, undefined)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    posthog.capture('after_a_layoff_viewed', { source: sourceFrom(params.get('utm_source')), utmSource: params.get('utm_source'), utmCampaign: params.get('utm_campaign') })
  }, [])

  // Straight into registration: no second question. The registration page fills in the situation from the source on the link,
  // and the lead cookie set by the action prefills their email on the details step.
  useEffect(() => {
    if (!state?.done) return
    router.replace(`${QUESTIONS_START_HREF}&from=${encodeURIComponent(source)}`)
  }, [state, source, router])

  if (state?.done) {
    return (
      <p role="status" className="max-w-xl rounded-2xl bg-white p-5 text-base font-semibold text-ink">
        Got it. Setting up your account…
      </p>
    )
  }

  return (
    <form
      action={action}
      noValidate
      className={cn('flex flex-col gap-3', className, pending && 'cursor-wait')}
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
        className="h-14 w-full rounded-lg border border-border bg-white px-4 text-lg text-ink"
      />
      <Button type="submit" size="lg" disabled={pending} className="h-14 w-full rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:bg-action hover:brightness-95">
        {pending ? 'Starting…' : 'Start my account'}
      </Button>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-white px-4 py-3 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
    </form>
  )
}
