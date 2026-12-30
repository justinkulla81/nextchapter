'use client'

import { X } from 'lucide-react'
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { saveAppliedJob, type ApplySaveState } from '@/lib/leads/apply-save'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { SaveJourneyStep } from '@/components/jobs/SaveJourneyStep'
import { OPEN_APPLY_GATE_EVENT } from '@/components/jobs/ReadFullPostingLink'
import { Dialog, DialogClose, DialogPopup } from '@/components/ui/dialog'
import { EMAIL_GIVEN_EVENT } from '@/components/capture/ResumeMatchBox'
import { useRegionArrival } from '@/components/regions/region-arrival'
import { RegionSignupForm } from '@/components/regions/RegionSignupForm'
import { saveRegionSignup } from '@/lib/regions/region-signup-actions'
import { regionBySlug } from '@/lib/regions/regions'
import { boardRoleLabel } from '@/lib/regions/board-roles'

// The Apply button on a public job page plus the one-field "save this job" box under it.
// Control: Apply opens the employer's page in a new tab; this page stays open behind it and the
// box appears, so the person finds it when they come back. Nothing blocks the apply.
// Gate (everyone, owner decision 2026-11-02): Apply first opens a prompt that asks for an email, with alert boxes for new jobs at this
// employer, with this title and in this industry. Saving opens the employer's page the same way, then the fit and account steps follow.
// The skip link stays, muted but readable (owner decision 2026-11-02: ask hard, say why, keep an exit). Someone who already gave an email on this browser (kept in localStorage) goes straight to the employer ('returning').
// Reached from a region board (src/components/regions/region-arrival.ts): Apply goes straight to the employer, and the board's one
// sign-up (RegionSignupForm, which saves this job too) takes the place of the save box, the résumé box and the Apply prompt.
// The prompt is a dialog (2026-12-30). It used to open in the page under the résumé box, and 339 of the 632 people who opened it in 30 days
// left without an answer (68% on phones). It holds the email form only; the résumé box stays on the page (JobResumeBox).
// `design: 'dialog'` on the apply_gate_* events marks the new version.
// Every apply_* event carries `variant` ('gate' or 'returning') so PostHog can compare Apply-through rate and emails captured per job-page view.
type Variant = 'returning' | 'gate'
const EMAIL_KEY = 'nc_apply_email_given_v1'
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function pickVariant(): Variant {
  try {
    return localStorage.getItem(EMAIL_KEY) ? 'returning' : 'gate'
  } catch {
    return 'gate'
  }
}

const noSubscribe = () => () => {}
// The résumé box sits in its own column; when it gets an email, Apply stops asking for one.
const onEmailGiven = (cb: () => void) => {
  window.addEventListener(EMAIL_GIVEN_EVENT, cb)
  return () => window.removeEventListener(EMAIL_GIVEN_EVENT, cb)
}

// A/B test on the gate's ask (2026-12-19, one variable): 'control' is "Enter your email to apply at <company>"; 'know_you' leads with
// "We can't help you if we don't know you". Each browser keeps the arm it was given (localStorage); every apply_gate_* event carries
// `ask`, so the email rate per arm is apply_gate_submitted / apply_gate_shown by `ask`. Judge it once each arm has a few hundred views.
type Ask = 'control' | 'know_you'
const ASK_KEY = 'nc_apply_gate_ask_v1'
function pickAsk(): Ask {
  try {
    const kept = localStorage.getItem(ASK_KEY)
    if (kept === 'control' || kept === 'know_you') return kept
    const arm: Ask = Math.random() < 0.5 ? 'control' : 'know_you'
    localStorage.setItem(ASK_KEY, arm)
    return arm
  } catch {
    return 'control'
  }
}

export function ApplyAndSave({ jobId, company, industry, applyUrl, emailOn, reminderOn }: { jobId: string; company: string; jobTitle: string; industry: string | null; applyUrl: string; emailOn: boolean; reminderOn: boolean }) {
  const [open, setOpen] = useState(false)
  const [trigger, setTrigger] = useState<'apply_click' | 'save_link' | 'apply_gate'>('save_link')
  // Read on the browser only; the server and the first paint say 'gate' (a button, never a bare link), then it settles on the saved variant.
  const variant = useSyncExternalStore<Variant>(onEmailGiven, pickVariant, () => 'gate')
  const ask = useSyncExternalStore<Ask>(noSubscribe, pickAsk, () => 'control')
  const [gateOpen, setGateOpen] = useState(false)
  const gateEmailRef = useRef<HTMLInputElement>(null)
  const gateTitleRef = useRef<HTMLHeadingElement>(null)
  const employerLinkRef = useRef<HTMLAnchorElement>(null)
  const [state, action, pending] = useActionState<ApplySaveState, FormData>(saveAppliedJob, undefined)
  const emailRef = useRef<HTMLInputElement>(null)
  const arrival = useRegionArrival()

  // The "Read the full posting" link lower on the page opens the same prompt.
  useEffect(() => {
    const open = () => {
      posthog.capture('apply_gate_shown', { jobId, company, variant, ask, design: 'dialog', via: 'read_more' })
      setGateOpen(true)
    }
    window.addEventListener(OPEN_APPLY_GATE_EVENT, open)
    return () => window.removeEventListener(OPEN_APPLY_GATE_EVENT, open)
  }, [jobId, company, variant, ask])

  // Close the gate when a save comes back (adjusting state while rendering, not in an effect).
  const [seenSaved, setSeenSaved] = useState(state?.saved)
  if (state?.saved !== seenSaved) {
    setSeenSaved(state?.saved)
    if (state?.saved) {
      setGateOpen(false)
      try {
        localStorage.setItem(EMAIL_KEY, '1')
      } catch {}
    }
  }

  useEffect(() => {
    if (open && trigger === 'save_link') emailRef.current?.focus()
  }, [open, trigger])

  function show(next: 'apply_click' | 'save_link' | 'apply_gate') {
    setTrigger(next)
    if (!open) posthog.capture('job_save_box_shown', { jobId, company, trigger: next })
    setOpen(true)
  }

  const fromRegion = regionBySlug(arrival?.region)
  if (fromRegion && arrival) {
    return (
      <div className="mt-6">
        <a
          href={applyUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={() => posthog.capture('public_job_apply_clicked', { jobId, company, placement: 'top', variant: 'region', region: fromRegion.slug })}
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full bg-action px-6 text-action-foreground hover:brightness-95')}
        >
          Apply on employer site
        </a>
        <div className="mt-4 max-w-2xl">
          <RegionSignupForm
            region={fromRegion.slug}
            regionName={fromRegion.name}
            orgName={fromRegion.ownerSlug ? fromRegion.orgName : null}
            roles={(fromRegion.rolePicks ?? []).map((r) => ({ key: r, label: boardRoleLabel(r) }))}
            action={saveRegionSignup.bind(null, fromRegion.slug)}
            search={arrival.query ? { query: arrival.query, label: arrival.label || 'your board search' } : undefined}
            jobId={jobId}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {variant === 'gate' ? (
          // A button, not a link, so the visitor log counts an Apply click only when they actually go to the employer.
          <button
            type="button"
            onClick={() => {
              posthog.capture('apply_gate_shown', { jobId, company, variant, ask, design: 'dialog' })
              setGateOpen(true)
            }}
            className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full bg-action px-6 text-action-foreground hover:brightness-95')}
          >
            Apply on employer site
          </button>
        ) : (
          <a
            href={applyUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={() => {
              posthog.capture('public_job_apply_clicked', { jobId, company, placement: 'top', variant })
              show('apply_click')
            }}
            className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-full bg-action px-6 text-action-foreground hover:brightness-95')}
          >
            Apply on employer site
          </a>
        )}
        {/* Gate only: the real link to the employer. Clicking it (by hand or from the prompt) is what counts as an Apply. */}
        <a
          ref={employerLinkRef}
          href={applyUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onClick={() => posthog.capture('public_job_apply_clicked', { jobId, company, placement: 'top', variant })}
        />
        {!open && (
          <button type="button" onClick={() => show('save_link')} className="text-sm font-medium text-brand underline underline-offset-4">
            Save this job
          </button>
        )}
      </div>


      <Dialog
        open={gateOpen && variant === 'gate'}
        onOpenChange={(next) => {
          if (!next) posthog.capture('apply_gate_dismissed', { jobId, company, variant, ask, design: 'dialog' })
          setGateOpen(next)
        }}
      >
        {/* On a touch screen the field is not focused for them: the keyboard would cover the rest of the prompt. */}
        <DialogPopup
          aria-labelledby="apply-gate-title"
          initialFocus={() => (window.matchMedia('(pointer: coarse)').matches ? gateTitleRef.current : gateEmailRef.current)}
          className={cn('theme-redesign max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-6 text-ink shadow-xl', pending && 'cursor-wait')}
        >
          <DialogClose aria-label="Close" className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <X className="size-5" aria-hidden />
          </DialogClose>
            <form
              action={action}
              noValidate
              onSubmit={(e) => {
                const email = String(new FormData(e.currentTarget).get('email') ?? '').trim()
                posthog.capture('apply_gate_submitted', { jobId, company, variant, ask, design: 'dialog', valid: EMAIL_SHAPE.test(email) })
                if (!EMAIL_SHAPE.test(email)) return
                // Open the employer's page inside this click, so the browser allows the new tab.
                employerLinkRef.current?.click()
                setTrigger('apply_gate')
                setOpen(true)
              }}
            >
              {ask === 'know_you' ? (
                <>
                  <h2 id="apply-gate-title" ref={gateTitleRef} tabIndex={-1} className="pr-10 outline-none text-xl font-semibold text-navy">We can’t help you if we don’t know you</h2>
                  <p className="mt-1 text-sm">Tell us where to send jobs like this one, and we’ll keep this one saved for you.</p>
                </>
              ) : (
                <h2 id="apply-gate-title" ref={gateTitleRef} tabIndex={-1} className="pr-10 outline-none text-xl font-semibold text-navy">Enter your email to apply at {company}</h2>
              )}
              <ul className="mt-2 space-y-1 text-sm">
                <li className="flex gap-2"><span aria-hidden className="text-success">✓</span><span>New jobs like this one in your inbox, so you hear first</span></li>
                <li className="flex gap-2"><span aria-hidden className="text-success">✓</span><span>This job saved, with a reminder to follow up</span></li>
              </ul>
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="trigger" value="apply_gate" />
              <div className="hidden" aria-hidden>
                <label htmlFor="gate-website">Website</label>
                <input id="gate-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
              </div>
              <label className="sr-only" htmlFor="gate-email">Email address</label>
              <input
                id="gate-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                ref={gateEmailRef}
                defaultValue={state?.email}
                placeholder="you@example.com"
                aria-invalid={state?.error ? true : undefined}
                className="mt-3 h-11 w-full rounded-lg border border-border bg-white px-3 text-base"
              />
              {state?.error && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {state.error}
                </p>
              )}
              {/* Subscribed to new jobs at this employer, with this title and in this industry; the server still asks them to confirm by email. */}
              <input type="hidden" name="alert_company" value="1" />
              <input type="hidden" name="alert_title" value="1" />
              {industry && <input type="hidden" name="alert_industry" value="1" />}
              <p className="mt-2 text-xs text-muted-foreground">One email a day at most, after you confirm. We never share your address. Unsubscribe any time.</p>
              <Button type="submit" disabled={pending} className="mt-4 h-auto min-h-11 w-full rounded-full bg-action px-5 py-2 whitespace-normal text-action-foreground hover:brightness-95">
                {pending ? 'Saving…' : `Save and go to ${company}`}
              </Button>
              <button
                type="button"
                onClick={() => {
                  posthog.capture('apply_gate_skipped', { jobId, company, variant, ask, design: 'dialog' })
                  employerLinkRef.current?.click()
                  setGateOpen(false)
                }}
                className="mt-3 block min-h-10 w-full text-center text-sm text-muted-foreground underline underline-offset-4"
              >
                No thanks, go to the employer site
              </button>
              <p className="mt-1 text-center text-sm">
                Already a member?{' '}
                <a
                  href={`/auth/login?next=${encodeURIComponent(`/dashboard/jobs/${jobId}?src=public_page`)}`}
                  onClick={() => posthog.capture('apply_gate_sign_in_clicked', { jobId, company, variant, ask, design: 'dialog' })}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  Sign in
                </a>
              </p>
            </form>
        </DialogPopup>
      </Dialog>

      {open && !(trigger === 'apply_gate' && !state?.saved) &&
        (state?.saved ? (
          <div className="mt-4">
            <p role="status" className="rounded-2xl border border-success/30 bg-success/5 px-4 py-3 text-sm">
              {state.emailed
                ? <>Saved. We emailed <span className="font-medium">{state.email}</span> a link back to this job{trigger === 'apply_click' && reminderOn ? ', and we’ll send a reminder in 3 days to follow up' : ''}.</>
                : reminderOn && (trigger === 'apply_click' || trigger === 'apply_gate')
                  ? <>Saved for <span className="font-medium">{state.email}</span>. We’ll email you this job, then a reminder in 3 days to follow up.</>
                  : <>Saved{state.email ? <> for <span className="font-medium">{state.email}</span></> : ''}. Keep this page open to come back to the job.</>}
            </p>
            {!!state.alerts && (
              <p className="mt-2 text-sm text-muted-foreground">
                {emailOn ? `Check ${state.email} to confirm your ${state.alerts === 1 ? 'job alert' : `${state.alerts} job alerts`}. They start after you click the link.` : `Your ${state.alerts === 1 ? 'job alert is' : `${state.alerts} job alerts are`} saved.`}
              </p>
            )}
            <SaveJourneyStep email={state.email ?? ''} what="job" properties={{ placement: 'job_saved', jobId, company, trigger }} />
          </div>
        ) : (
          <form
            action={action}
            noValidate
            className={cn('mt-4 rounded-2xl border border-border bg-white p-4', pending && 'cursor-wait')}
            onSubmit={() => posthog.capture('job_save_submitted_client', { jobId, company, trigger })}
          >
            <p className="text-sm font-semibold">{trigger === 'apply_click' ? `Applying to ${company}? We’ll keep track of it for you.` : 'Keep this job and see how you fit.'}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {trigger === 'apply_click' && reminderOn
                ? 'We email you this job now and a reminder in 3 days to follow up. Optional.'
                : emailOn
                  ? 'We email you the job so you can find it again. Then create a free account to see your fit.'
                  : 'Save it with your email, then join free to see your fit.'}
            </p>
            <input type="hidden" name="jobId" value={jobId} />
            <input type="hidden" name="trigger" value={trigger} />
            <div className="hidden" aria-hidden>
              <label htmlFor="save-website">Website</label>
              <input id="save-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <label className="sr-only" htmlFor="save-email">Email address</label>
              <input
                ref={emailRef}
                id="save-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                defaultValue={state?.email}
                placeholder="you@example.com"
                aria-invalid={state?.error ? true : undefined}
                className="h-11 flex-1 rounded-lg border border-border bg-white px-3 text-base"
              />
              <Button
                type="submit"
                disabled={pending}
                className="h-11 rounded-full bg-action px-5 text-action-foreground hover:brightness-95"
              >
                {pending ? 'Saving…' : trigger === 'apply_click' && reminderOn ? 'Remind me to follow up' : emailOn ? 'Email me this job' : 'Save this job'}
              </Button>
            </div>
            {state?.error && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {state.error}
              </p>
            )}
          </form>
        ))}

    </div>
  )
}
