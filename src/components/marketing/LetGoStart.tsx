'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { findJobsAfterLayoff, saveAndSeeJobs, suggestLetGoCompanies } from '@/lib/layoffs/let-go-actions'
import type { CompanySuggestion, LetGoState } from '@/lib/layoffs/let-go-types'
import type { SavedSearchState } from '@/lib/leads/actions'
import { afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { posthog } from '@/lib/posthog/client'

const H1 = 'font-display text-4xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-6xl'
const LEAD = 'mx-auto mt-5 max-w-2xl text-lg text-muted-foreground'
const BUTTON = 'inline-flex h-16 shrink-0 items-center justify-center rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:brightness-95'
const FIELD = 'h-16 w-full rounded-full border border-border bg-white px-7 text-lg text-ink shadow-sm'
const NOTE = 'mt-4 text-sm text-muted-foreground'

type Found = Extract<LetGoState, { status: 'found' }>

/**
 * The top of /after-a-layoff, in two steps (owner, 2026-12-30): the company that let them go and their job title, answered with how many
 * jobs are open; then their email, which opens the job search with both filled in and saves it as a job alert. `linked` is the company
 * a link names (/after-a-layoff?company=oracle).
 */
export function LetGoStart({ initial, linked = null, utmSource }: { initial: LetGoState; linked?: CompanySuggestion | null; utmSource: string | null }) {
  const [state, action, pending] = useActionState(findJobsAfterLayoff, initial)
  const [changing, setChanging] = useState<LetGoState | null>(null)
  const [typed, setTyped] = useState({ company: initial.status === 'ask' ? initial.company : '', title: initial.status === 'ask' ? initial.title : '' })
  const source = afterLayoffSource(utmSource)

  useEffect(() => {
    posthog.capture('after_a_layoff_viewed', { source, utmSource, utmCampaign: new URLSearchParams(window.location.search).get('utm_campaign'), company: linked?.slug ?? null })
    // Once, for the page as it was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (state === initial || state.status !== 'found') return
    posthog.capture('after_a_layoff_company_answered', { source, company: state.company?.slug ?? null, title: state.title, jobs: state.total, jobsCapped: state.totalCapped })
  }, [state, initial, source])

  const found = state.status === 'found' && changing !== state ? state : null
  return (
    <div className="mx-auto max-w-4xl text-center">
      <SpinnerCursor active={pending} />
      {found ? (
        <EmailStep found={found} source={source} onChange={() => setChanging(state)} />
      ) : (
        <>
          <h1 id="fired-heading" className={H1}>{linked ? `Let go from ${linked.name}? See who is hiring now.` : 'Laid off? See who is hiring now.'}</h1>
          <p className={LEAD}>Tell us where you worked and what you did. We find the open jobs that match.</p>
          <QuestionsForm action={action} pending={pending} error={state.status === 'ask' ? state.error : undefined} typed={typed} onType={setTyped} />
        </>
      )}
    </div>
  )
}

function headline({ total, totalCapped, title, company }: Found): string {
  const where = company ? ` at companies like ${company.name}` : ''
  if (!total) return `Your ${title} search is ready.`
  if (total === 1) return `1 ${title} job is open${where}.`
  return `${totalCapped ? 'More than ' : ''}${total.toLocaleString('en-US')} ${title} jobs are open${where}.`
}

function EmailStep({ found, source, onChange }: { found: Found; source: string; onChange: () => void }) {
  const [state, action, pending] = useActionState<SavedSearchState, FormData>(saveAndSeeJobs, undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  // The form they were typing in is gone: move to the answer, so a keyboard or screen reader is not left at the top of the page.
  useEffect(() => heading.current?.focus(), [])

  return (
    <div>
      <SpinnerCursor active={pending} />
      <h1 id="fired-heading" ref={heading} tabIndex={-1} className={`${H1} outline-none`}>{headline(found)}</h1>
      <p className={LEAD}>{found.total ? 'Enter your email to see them. We will email you new ones too.' : 'Enter your email to open it. We will email you new jobs when they are posted.'}</p>
      <form
        action={action}
        noValidate
        onSubmit={() => posthog.capture('after_a_layoff_email_submitted_client', { source, company: found.company?.slug ?? null, title: found.title })}
        className="mx-auto mt-8 max-w-2xl"
      >
        <input type="hidden" name="q" value={found.title} />
        <input type="hidden" name="like" value={found.company?.slug ?? ''} />
        <input type="hidden" name="source" value={source} />
        <div className="hidden" aria-hidden>
          <label htmlFor="let-go-website">Website</label>
          <input id="let-go-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="let-go-email" className="sr-only">Email address</label>
          <input id="let-go-email" name="email" type="email" inputMode="email" autoComplete="email" maxLength={200} defaultValue={state?.email} placeholder="you@example.com" aria-invalid={state?.error ? true : undefined} className={FIELD} />
          <button type="submit" disabled={pending} className={BUTTON}>{pending ? 'Opening…' : 'See the jobs'}</button>
        </div>
        {state?.error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{state.error}</p>}
        <p className={NOTE}>Free. Unsubscribe any time.</p>
      </form>
      <button type="button" onClick={onChange} className="mt-4 text-sm font-semibold text-brand underline underline-offset-4">Change company or title</button>
    </div>
  )
}

type Typed = { company: string; title: string }

function QuestionsForm({ action, pending, error, typed, onType }: { action: (f: FormData) => void; pending: boolean; error?: string; typed: Typed; onType: (t: Typed) => void }) {
  const [hits, setHits] = useState<CompanySuggestion[]>([])
  const titleField = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(0)

  function typeCompany(v: string) {
    onType({ ...typed, company: v })
    if (timer.current) clearTimeout(timer.current)
    const mine = ++latest.current
    if (v.trim().length < 2) return setHits([])
    timer.current = setTimeout(async () => {
      const found = await suggestLetGoCompanies(v).catch(() => [])
      if (mine === latest.current) setHits(found)
    }, 250)
  }
  function stopSuggesting() {
    if (timer.current) clearTimeout(timer.current)
    latest.current++
    setHits([])
  }
  function pick(c: CompanySuggestion) {
    stopSuggesting()
    onType({ ...typed, company: c.name })
    titleField.current?.focus()
  }

  return (
    <form action={action} noValidate onSubmit={stopSuggesting} onKeyDown={(e) => { if (e.key === 'Escape') stopSuggesting() }} className="mx-auto mt-8 max-w-4xl">
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative w-full text-left">
          <label htmlFor="let-go-company" className="sr-only">Company that let you go</label>
          <input id="let-go-company" name="company" type="text" autoComplete="off" maxLength={80} value={typed.company} onChange={(e) => typeCompany(e.target.value)} placeholder="Company that let you go" className={FIELD} />
          {hits.length > 0 && (
            <ul aria-label="Companies" className="absolute inset-x-0 top-full z-10 mt-2 overflow-hidden rounded-2xl border border-border bg-white py-2 shadow-lg">
              {hits.map((c) => (
                <li key={c.slug}>
                  <button type="button" onClick={() => pick(c)} className="block w-full px-7 py-2.5 text-left text-base text-ink hover:bg-tint-sky">{c.name}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="w-full">
          <label htmlFor="let-go-title" className="sr-only">Your job title</label>
          <input ref={titleField} id="let-go-title" name="title" type="text" autoComplete="organization-title" maxLength={80} value={typed.title} onFocus={stopSuggesting} onChange={(e) => onType({ ...typed, title: e.target.value })} placeholder="Your job title" className={FIELD} />
        </div>
        <button type="submit" disabled={pending} className={BUTTON}>{pending ? 'Looking…' : 'Find my jobs'}</button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error}</p>}
      <p className={NOTE}>Free. No account needed.</p>
    </form>
  )
}
