'use client'

import { useActionState, useEffect } from 'react'
import posthog from 'posthog-js'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import type { RegionAlertState } from '@/lib/regions/region-alert-actions'
import { US_STATES } from '@/lib/constants/us-states'

type Action = (prev: RegionAlertState, f: FormData) => Promise<RegionAlertState>

/**
 * The region job alert sign-up: an email, an optional keyword and an optional industry, or, from the board's "Email me new jobs for
 * this search", the search the visitor had (shown in words, with a link back to change it). The page's one registration ask.
 */
export function RegionAlertForm({ region, regionName, industries, action, search, orgName = null }: {
  region: string
  /** The region's organization: offers "Let <org> see my name and follow up with me" (off unless ticked). */
  orgName?: string | null
  regionName: string
  industries: { slug: string; label: string }[]
  action: Action
  search?: { query: string; label: string; boardHref: string }
}) {
  const [state, submit] = useActionState<RegionAlertState, FormData>(action, undefined)
  useEffect(() => {
    if (state?.saved) posthog.capture('region_alert_subscribed', { region, industry: state.industry || null, hasKeyword: !!state.keyword, savedSearch: !!search, confirmEmailed: !!state.confirmEmailed, homeState: state.homeState || null, followUp: !!state.followUp })
  }, [state, region, search])
  if (state?.saved) {
    return (
      <div role="status" className="rounded-xl bg-navy p-6 text-white">
        <p className="text-lg font-semibold">Check your inbox.</p>
        <p className="mt-1 text-sm text-white/85">
          {state.confirmEmailed ? `We sent a link to ${state.email}. Click it and the weekly email of new ${regionName} jobs starts.` : `You are signed up for new ${regionName} jobs at ${state.email}.`}
        </p>
      </div>
    )
  }
  return (
    <form action={submit} className="space-y-4 rounded-xl bg-navy p-6 text-white">
      <div>
        <p className="text-lg font-semibold">Email me new {regionName} jobs each week</p>
        <p className="mt-1 text-sm text-white/85">One email a week, only when there are new jobs. Unsubscribe from any email.</p>
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {search ? (
        <div className="rounded-lg bg-white/10 px-4 py-3 text-sm">
          <input type="hidden" name="search" value={search.query} />
          <p className="font-semibold">Your search: {search.label}</p>
          <a href={search.boardHref} className="mt-1 inline-block text-white underline underline-offset-4">
            Change this search
          </a>
        </div>
      ) : (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ra-keyword" className="text-white">Job title or keyword (optional)</Label>
          <Input id="ra-keyword" name="keyword" defaultValue={state?.keyword ?? ''} maxLength={60} placeholder="Accountant, nurse, forklift" className="bg-white text-ink" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ra-industry" className="text-white">Field (optional)</Label>
          <select id="ra-industry" name="industry" defaultValue={state?.industry ?? ''} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm text-ink">
            <option value="">Every field</option>
            {industries.map((i) => (
              <option key={i.slug} value={i.slug}>
                {i.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="ra-email" className="text-white">Your email</Label>
        <Input id="ra-email" name="email" type="email" required defaultValue={state?.email ?? ''} placeholder="name@example.com" className="bg-white text-ink" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ra-state" className="text-white">State you live in (optional)</Label>
        <select id="ra-state" name="homeState" defaultValue={state?.homeState ?? ''} className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm text-ink">
          <option value="">Prefer not to say</option>
          {US_STATES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      {orgName && (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="followUp" value="yes" defaultChecked={!!state?.followUp} className="mt-0.5 size-4" />
          <span>
            <span className="font-medium">Let {orgName} see my name and follow up with me</span>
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
        Email me new jobs
      </SubmitButton>
    </form>
  )
}
