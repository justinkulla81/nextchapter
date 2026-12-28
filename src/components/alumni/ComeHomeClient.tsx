'use client'

// The Come home page's interactive parts (src/app/i/[slug]/come-home): the field choice, the page-view event, and the page's one
// registration ask, "Send me my link" (the navy box, in place of the next-step box).

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'
import { Label } from '@/components/ui/label'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { JOB_FAMILIES } from '@/lib/campaigns/campaign-links'
import { cn } from '@/lib/utils'

export type ComeHomeSignUpResult = { ok: true; emailed: boolean; welcome?: string } | { ok: false; error: string; signIn?: string }

export function ComeHomeViewed({ orgId, campaignLink, partnerId, field, fromCbsa }: { orgId: string; campaignLink: string | null; partnerId: string | null; field: string | null; fromCbsa: string | null }) {
  useEffect(() => {
    posthog.capture('come_home_page_viewed', { orgId, campaignLink, partnerId, field, fromCbsa })
  }, [orgId, campaignLink, partnerId, field, fromCbsa])
  return null
}

/** "Your field": eleven job families, so a list. Choosing one reloads the jobs; the other choices stay on the address. */
export function FieldPicker({ value, orgId, campaignLink }: { value: string | null; orgId: string; campaignLink: string | null }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <SpinnerCursor active={pending} />
      <Label htmlFor="come-home-field">Your field</Label>
      <select
        id="come-home-field"
        className="h-11 w-full max-w-md rounded-md border border-border bg-white px-3 text-base"
        value={value ?? ''}
        disabled={pending}
        onChange={(e) => {
          const soc = e.target.value
          posthog.capture('come_home_field_chosen', { orgId, campaignLink, field: soc || null })
          const q = new URLSearchParams(window.location.search)
          if (soc) q.set('field', soc)
          else q.delete('field')
          start(() => router.replace(`?${q.toString()}`, { scroll: false }))
        }}
      >
        <option value="">Every field</option>
        {JOB_FAMILIES.map((f) => (
          <option key={f.soc} value={f.soc}>
            {f.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/**
 * The one ask: name and email, and we email their personal link (or, signed in as that address, go straight to the welcome step).
 * The college is told only on their yes, asked on the next screen.
 */
export function ComeHomeSignUpBox({
  headline,
  sentence,
  action,
  orgId,
  campaignLink,
  partnerId,
  signedIn,
}: {
  headline: string
  sentence: string
  action: (input: { firstName: string; lastName: string; email: string; website: string }) => Promise<ComeHomeSignUpResult>
  orgId: string
  campaignLink: string | null
  partnerId: string | null
  signedIn?: { firstName: string | null; lastName: string | null; email: string | null } | null
}) {
  const router = useRouter()
  const [firstName, setFirstName] = useState(signedIn?.firstName ?? '')
  const [lastName, setLastName] = useState(signedIn?.lastName ?? '')
  const [email, setEmail] = useState(signedIn?.email ?? '')
  const [website, setWebsite] = useState('')
  const [result, setResult] = useState<ComeHomeSignUpResult | null>(null)
  const [pending, start] = useTransition()
  const disabledWhy = !firstName.trim() ? 'Add your first name.' : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'Add an email you read.' : null

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (disabledWhy) {
      setResult({ ok: false, error: disabledWhy })
      return
    }
    start(async () => {
      const r = await action({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), website }).catch((): ComeHomeSignUpResult => ({ ok: false, error: 'That didn’t go through. Try again in a minute.' }))
      setResult(r)
      posthog.capture('come_home_signup_submitted', { orgId, campaignLink, partnerId, ok: r.ok, emailed: r.ok ? r.emailed : false, signedIn: !!signedIn })
      if (r.ok && r.welcome) router.push(r.welcome)
    })
  }

  const field = 'h-11 w-full rounded-md border border-white/30 bg-white px-3 text-base text-ink placeholder:text-muted-foreground'
  return (
    <section id="get-started" aria-label="Next step" className={cn('scroll-mt-6 rounded-3xl bg-navy p-4 text-white sm:p-5', pending && 'cursor-wait')}>
      <SpinnerCursor active={pending} />
      <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{headline}</h2>
      <p className="mt-1 max-w-2xl text-sm text-white/85">{sentence}</p>
      {result?.ok && !result.welcome ? (
        <p role="status" className="mt-3 rounded-xl bg-white/10 p-3 text-sm">
          {result.emailed ? `Check ${email.trim()}: your link is on its way. It opens your free account.` : 'You’re on the list. Check your inbox for your link.'}
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="ch-first" className="text-white">First name</Label>
            <input id="ch-first" className={field} value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" maxLength={80} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ch-last" className="text-white">Last name</Label>
            <input id="ch-last" className={field} value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" maxLength={80} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ch-email" className="text-white">Email</Label>
            <input id="ch-email" type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={200} />
          </div>
          {/* People cannot see this field; a bot fills it. */}
          <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" className="sr-only" aria-hidden="true" />
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-action px-6 text-base font-semibold text-action-foreground hover:brightness-95 disabled:opacity-60"
          >
            {pending ? 'Sending…' : signedIn?.email ? 'Open my account' : 'Send me my link'}
          </button>
        </form>
      )}
      {result && !result.ok && (
        <p role="alert" className="mt-2 text-sm text-amber-200">
          {result.error}{' '}
          {result.signIn && (
            <a href={result.signIn} className="font-semibold underline">
              Sign in
            </a>
          )}
        </p>
      )}
      <p className="mt-2 text-xs text-white/70">Free. Your search stays yours: you choose what anyone sees.</p>
    </section>
  )
}
