'use client'

import { useActionState, useEffect, useState } from 'react'
import posthog from 'posthog-js'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import type { RegionSignupState } from '@/lib/regions/region-signup-actions'
import { US_STATES } from '@/lib/constants/us-states'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'
import { regionShortName } from '@/lib/regions/referral-share'
import { keepRefTag } from './region-arrival'

type Action = (prev: RegionSignupState, f: FormData) => Promise<RegionSignupState>

/**
 * The region board's one sign-up (src/lib/regions/region-signup-actions.ts): email, the state they live in, the role they want and
 * "<org> may follow up with me" (off unless ticked). It creates the weekly job email for the board's current search and the person's
 * record with the organization; on a job page it saves the job too. Then one optional step: the résumé. The page's one registration
 * ask, never a wall: the jobs and Apply work without it.
 */
export function RegionSignupForm({ region, regionName, orgName = null, roles, action, search, jobId, initialState }: {
  region: string
  regionName: string
  /** The region's organization: offers "<org> may follow up with me". None: the box is left out. */
  orgName?: string | null
  /** The board's role picks; "Other" is added. Empty: a job title box instead. */
  roles: { key: string; label: string }[]
  action: Action
  /** The board's current filters, kept by the job email (query string and words). */
  search?: { query: string; label: string; boardHref?: string }
  /** On a job page: the job is saved too. */
  jobId?: string
  /** For the design preview only. */
  initialState?: RegionSignupState
}) {
  const [state, submit] = useActionState<RegionSignupState, FormData>(action, initialState)
  const [role, setRole] = useState(state?.role ?? '')
  const place = regionShortName(regionName)
  useEffect(() => {
    if (!state?.saved || !state.email) return
    keepRefTag(region, state.refTag ?? null)
    posthog.capture('unified_signup_submitted', { region, institutionId: state.institutionId ?? null, role: state.role || null, homeState: state.homeState || null, followUp: !!state.followUp, existingAccount: !!state.existingAccount, returning: !!state.returning, jobId: jobId ?? null, savedSearch: !!search?.query })
  }, [state, region, jobId, search])

  if (state?.saved) {
    const resumeHref = state.existingAccount ? `/auth/login?next=${encodeURIComponent('/dashboard/resume')}` : MARKET_REALITY_START_HREF
    return (
      <div role="status" className="rounded-xl bg-navy p-6 text-white">
        <p className="text-lg font-semibold">{state.existingAccount ? 'Added to your account.' : state.returning ? 'You were already signed up.' : 'You’re in. Check your inbox.'}</p>
        <p className="mt-1 text-sm text-white/85">
          {state.existingAccount
            ? `${state.email} already has a NextChapter account, so we added these ${place} jobs to it instead of opening a second one.`
            : state.returning
              ? `${state.email} already gets these ${place} jobs. We kept your sign-up as it was.`
              : state.confirmEmailed
                ? `We sent a link to ${state.email}. Click it and the weekly email of new ${place} jobs starts.`
                : `New ${place} jobs will go to ${state.email} each week.`}
          {state.jobSaved ? ' This job is saved too.' : ''}
        </p>
        <div className="mt-5 rounded-lg bg-white/10 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-white/70">Step 2, optional</p>
          <p className="mt-1 font-semibold">Add your résumé so {place} employers can find you</p>
          <a
            href={resumeHref}
            onClick={() => posthog.capture('unified_signup_resume_clicked', { region, institutionId: state.institutionId ?? null, existingAccount: !!state.existingAccount, jobId: jobId ?? null })}
            className="mt-3 inline-flex h-10 items-center rounded-full bg-action px-5 text-sm font-semibold text-action-foreground hover:brightness-95"
          >
            {state.existingAccount ? 'Sign in to add your résumé' : 'Add my résumé'}
          </a>
        </div>
      </div>
    )
  }

  const choices = roles.length ? [...roles, { key: 'other', label: 'Other' }] : []
  const showTitle = !roles.length || role === 'other'
  return (
    <form action={submit} id="region-signup" className="space-y-4 rounded-xl bg-navy p-6 text-white">
      <div>
        <p className="text-lg font-semibold">{jobId ? `Save this job and get new ${place} jobs each week` : `Get new ${place} jobs each week`}</p>
        <p className="mt-1 text-sm text-white/85">One email a week, only when there are new jobs. Unsubscribe from any email.</p>
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {search?.query && <input type="hidden" name="search" value={search.query} />}
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      {search?.query && (
        <p className="rounded-lg bg-white/10 px-4 py-3 text-sm">
          <span className="font-semibold">Your search: {search.label}</span>
          {search.boardHref && (
            <a href={search.boardHref} className="ml-2 text-white underline underline-offset-4">
              Change it
            </a>
          )}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rs-email" className="text-white">Your email</Label>
          <Input id="rs-email" name="email" type="email" inputMode="email" autoComplete="email" required defaultValue={state?.email ?? ''} placeholder="name@example.com" aria-invalid={state?.error ? true : undefined} className="bg-white text-ink" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rs-state" className="text-white">State you live in</Label>
          <select id="rs-state" name="homeState" defaultValue={state?.homeState ?? ''} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm text-ink">
            <option value="">Prefer not to say</option>
            {US_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {choices.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">The role you want</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {choices.map((c) => (
              <label key={c.key} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white ${role === c.key ? 'border-white bg-white text-navy' : 'border-white/40 text-white hover:border-white'}`}>
                <input type="radio" name="role" value={c.key} checked={role === c.key} onChange={() => setRole(c.key)} className="sr-only" />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {showTitle && (
        <div className="space-y-1.5">
          <Label htmlFor="rs-title" className="text-white">Job title (optional)</Label>
          <Input id="rs-title" name="title" defaultValue={state?.title ?? ''} maxLength={60} placeholder="Accountant, nurse, plant manager" className="bg-white text-ink" />
        </div>
      )}
      {orgName && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="followUp" value="yes" defaultChecked={!!state?.followUp} className="mt-0.5 size-4" />
          <span>
            <span className="font-medium">{orgName} may follow up with me</span>
            <span className="block text-white/85">Off: only the job emails. On: {orgName} sees your email and can reach out about moving here and local employers that are hiring.</span>
          </span>
        </label>
      )}
      {state?.error && (
        <p role="alert" className="text-sm font-medium text-tint-sun">
          {state.error}
        </p>
      )}
      <SubmitButton pendingLabel="Signing you up…" className="rounded-full bg-action px-6 text-action-foreground hover:brightness-95">
        {jobId ? 'Save it and email me jobs' : 'Email me new jobs'}
      </SubmitButton>
    </form>
  )
}
