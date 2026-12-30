'use client'

import Link from 'next/link'
import { useActionState, useEffect, useRef, useState } from 'react'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { showWhoIsHiring, suggestLetGoCompanies } from '@/lib/layoffs/let-go-actions'
import type { CompanySuggestion, LetGoState } from '@/lib/layoffs/let-go-types'
import { afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'
import { posthog } from '@/lib/posthog/client'

const H1 = 'font-display text-4xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-6xl'
const BUTTON = 'inline-flex h-16 shrink-0 items-center justify-center rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:brightness-95'
const FIELD = 'h-16 w-full rounded-full border border-border bg-white px-7 text-lg text-ink shadow-sm'

/**
 * The top of /after-a-layoff. The offer comes first and costs nothing, not even an email: name the company that let you go and see who
 * is hiring in the same line of work. The one registration ask is the button under the answer. `initial` is already the answer when the
 * link names the company (/after-a-layoff?company=oracle).
 */
export function LetGoStart({ initial, industries, utmSource }: { initial: LetGoState; industries: string[]; utmSource: string | null }) {
  const [state, action, pending] = useActionState(showWhoIsHiring, initial)
  const [changing, setChanging] = useState<LetGoState | null>(null)
  const source = afterLayoffSource(utmSource)
  const view: LetGoState = changing === state ? { status: 'ask' } : state

  useEffect(() => {
    posthog.capture('after_a_layoff_viewed', { source, utmSource, utmCampaign: new URLSearchParams(window.location.search).get('utm_campaign'), company: initial.status === 'found' ? (initial.company?.slug ?? null) : null })
    // Once, for the page as it was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (state === initial) return
    if (state.status === 'found') {
      posthog.capture('after_a_layoff_company_answered', { source, company: state.company?.slug ?? null, industry: state.industry, employers: state.employers.length, state: state.stateName })
      // The address becomes one they can keep or pass to a colleague.
      if (state.company) {
        const url = new URL(window.location.href)
        url.searchParams.set('company', state.company.slug)
        window.history.replaceState(null, '', url)
      }
    } else if (state.status === 'unknown') {
      posthog.capture('after_a_layoff_company_not_found', { source })
    }
  }, [state, initial, source])

  return (
    <div className="mx-auto max-w-4xl text-center">
      <SpinnerCursor active={pending} />
      {view.status === 'found' ? (
        <div role="status">
          <h1 id="fired-heading" className={H1}>
            {view.company ? `Let go from ${view.company.name}? These companies are hiring.` : 'These companies are hiring.'}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            {view.total.toLocaleString('en-US')} {view.industry} employers have 25 or more open jobs{view.stateName ? ` and hire in ${view.stateName}` : ''}. Start with these.
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-3 text-left lg:grid-cols-4">
            {view.employers.map((e) => (
              <li key={e.href}>
                <Link
                  prefetch={false}
                  href={e.href}
                  target="_blank"
                  onClick={() => posthog.capture('after_a_layoff_employer_clicked', { source, employer: e.href.split('/').pop(), company: view.company?.slug ?? null })}
                  className="flex h-full flex-col justify-between gap-2 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-border hover:ring-navy"
                >
                  <span className="text-base font-semibold text-ink">{e.name}</span>
                  <span className="text-sm text-brand underline underline-offset-4">{e.openNow.toLocaleString('en-US')} open jobs</span>
                </Link>
              </li>
            ))}
          </ul>
          <a
            href={`${QUESTIONS_START_HREF}&from=${encodeURIComponent(source)}`}
            onClick={() => posthog.capture('after_a_layoff_registration_started', { source, company: view.company?.slug ?? null, industry: view.industry })}
            className={`${BUTTON} mt-8`}
          >
            Find the jobs that fit me
          </a>
          <p className="mt-3 text-sm text-muted-foreground">Free. No email and no résumé needed to start.</p>
          <button type="button" onClick={() => setChanging(state)} className="mt-4 text-sm font-semibold text-brand underline underline-offset-4">
            {view.company ? `Not ${view.company.name}? Change it` : 'Search a company instead'}
          </button>
        </div>
      ) : (
        <>
          <h1 id="fired-heading" className={H1}>Laid off? See who is hiring now.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            Tell us which company let you go. We show you the employers in the same line of work that are hiring.
          </p>
          {view.status === 'unknown' ? (
            <form action={action} noValidate className="mx-auto mt-8 max-w-2xl">
              <label htmlFor="let-go-industry" className="mb-3 block text-base font-semibold text-ink">We do not have that company yet. What kind of company was it?</label>
              <input type="hidden" name="company" value={view.typed} />
              <div className="flex flex-col gap-3 sm:flex-row">
                <select id="let-go-industry" name="industry" defaultValue="" className={FIELD}>
                  <option value="">Choose one</option>
                  {industries.map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
                <button type="submit" disabled={pending} className={BUTTON}>{pending ? 'Looking…' : 'Show me who is hiring'}</button>
              </div>
              {view.error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{view.error}</p>}
              <button type="button" onClick={() => setChanging(state)} className="mt-4 text-sm font-semibold text-brand underline underline-offset-4">Type the company again</button>
            </form>
          ) : (
            <CompanyForm action={action} pending={pending} error={view.error} />
          )}
        </>
      )}
    </div>
  )
}

function CompanyForm({ action, pending, error }: { action: (f: FormData) => void; pending: boolean; error?: string }) {
  const [typed, setTyped] = useState('')
  const [hits, setHits] = useState<CompanySuggestion[]>([])
  const form = useRef<HTMLFormElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(0)

  function type(v: string) {
    setTyped(v)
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
    setTyped(c.name)
    if (field.current) field.current.value = c.name
    form.current?.requestSubmit()
  }

  return (
    <form ref={form} action={action} noValidate onSubmit={stopSuggesting} onKeyDown={(e) => { if (e.key === 'Escape') stopSuggesting() }} className="mx-auto mt-8 max-w-2xl">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative w-full text-left">
          <label htmlFor="let-go-company" className="sr-only">Company that let you go</label>
          <input ref={field} id="let-go-company" name="company" type="text" autoComplete="off" maxLength={80} value={typed} onChange={(e) => type(e.target.value)} placeholder="Company that let you go" aria-invalid={error ? true : undefined} className={FIELD} />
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
        <button type="submit" disabled={pending} className={BUTTON}>{pending ? 'Looking…' : 'Show me who is hiring'}</button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error}</p>}
      <p className="mt-4 text-sm text-muted-foreground">Free. No email, no account.</p>
    </form>
  )
}
