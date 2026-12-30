'use client'

import { useEffect, useState } from 'react'
import { AfterLayoffForm } from '@/components/marketing/AfterLayoffForm'
import { rememberState, useVisitorState } from '@/lib/capture/visitor-state'
import { afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import type { UnemploymentState } from '@/lib/marketing/unemployment-start'
import { posthog } from '@/lib/posthog/client'

/**
 * The top of /after-a-layoff (owner, 2026-12-30: get their email and get them started on their transition). The offer is a plan for the
 * first week, shown beside the form with what their own state pays; the email sends it and opens registration. `company` is the one a
 * link names (/after-a-layoff?company=oracle).
 */
export function AfterLayoffStart({ states, company, utmSource }: { states: UnemploymentState[]; company: { name: string; key: string } | null; utmSource: string | null }) {
  const visitor = useVisitorState()
  const [picked, setPicked] = useState<string | null>(null)
  const code = picked ?? visitor.state ?? ''
  const state = states.find((s) => s.code === code) ?? null

  useEffect(() => {
    posthog.capture('after_a_layoff_viewed', { source: afterLayoffSource(utmSource), utmSource, utmCampaign: new URLSearchParams(window.location.search).get('utm_campaign'), company: company?.key ?? null, offer: 'first_week_plan' })
    // Once, for the page as it was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 lg:grid-cols-[1.2fr_1fr] lg:gap-14 [&>*]:min-w-0">
      <div>
        <h1 id="fired-heading" className="font-display text-4xl leading-[1.1] font-semibold tracking-tight text-balance text-ink sm:text-6xl">
          {company ? `Let go from ${company.name}?` : 'Laid off?'} Start your next chapter today.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
          We email you a plan for your first week. Then you open a free account that finds the jobs that fit you and coaches you through the search.
        </p>
        <div className="mt-8 max-w-xl">
          <AfterLayoffForm homeState={state?.code ?? ''} />
          <p className="mt-4 text-sm text-muted-foreground">Free. No résumé needed to start.</p>
        </div>
      </div>

      <section aria-labelledby="week-title" className="rounded-3xl border border-border bg-white p-6 shadow-lg sm:p-8">
        <h2 id="week-title" className="font-display text-2xl font-semibold text-ink">Your first week</h2>
        <ol className="mt-5 space-y-5">
          <Step n={1} title="File for unemployment">
            <label className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="sr-only">State you worked in</span>
              <select
                value={code}
                onChange={(e) => {
                  setPicked(e.target.value)
                  rememberState(e.target.value)
                  posthog.capture('after_a_layoff_state_picked', { state: e.target.value, placement: 'plan' })
                }}
                className="h-10 max-w-full rounded-lg border border-border bg-white px-2 text-base font-semibold text-ink"
              >
                <option value="">Choose your state</option>
                {states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
              <span aria-live="polite">{!state ? 'to see what it pays.' : state.maxWeekly == null ? 'sets the weekly amount.' : `pays up to $${state.maxWeekly.toLocaleString('en-US')} a week.`}</span>
            </label>
          </Step>
          <Step n={2} title="Tell five people you trust">Say that you are looking, and what you want next.</Step>
          <Step n={3} title="Get your hireability score">See how employers read your résumé, and what to fix first.</Step>
        </ol>
        <p className="mt-6 border-t border-border pt-5 text-base text-muted-foreground">
          <span className="font-semibold text-ink">After that:</span> jobs that fit you, with the reason for each, and a weekly check-in that adjusts your plan.
        </p>
      </section>
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tint-sky text-base font-semibold text-brand">{n}</span>
      <div className="min-w-0">
        <p className="text-lg font-semibold text-ink">{title}</p>
        <div className="mt-1 text-base leading-relaxed text-muted-foreground">{children}</div>
      </div>
    </li>
  )
}
