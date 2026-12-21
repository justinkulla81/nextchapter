'use client'

// Buttons for the three member loops (src/lib/workforce/member-loops.ts). Each shows a busy cursor while it runs and says
// what happened, or what went wrong, in place.

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import { giveMoverCoaching, partnerLink, sendTalentInterest } from '@/app/i/[slug]/(portal)/member-loops-actions'
import { setMyConsent } from '@/app/i/[slug]/(portal)/member-actions'

type Result = { error?: string; message?: string; ok?: boolean }

function Msg({ r }: { r: Result | null }) {
  if (!r) return null
  return r.error ? (
    <p role="alert" className="text-sm text-destructive">
      {r.error}
    </p>
  ) : r.message ? (
    <p role="status" className="text-sm text-muted-foreground">
      {r.message}
    </p>
  ) : null
}

/** A hiring member company's "Interested" on an anonymous card. */
export function ExchangeInterestButton({ slug, memberId, fieldMatch }: { slug: string; memberId: string; fieldMatch: boolean }) {
  const [pending, start] = useTransition()
  const [r, setR] = useState<Result | null>(null)
  if (r?.ok) return <Msg r={r} />
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <Button size="sm" disabled={pending} onClick={() => start(async () => setR(await sendTalentInterest(slug, memberId, fieldMatch)))}>
        {pending ? 'Sending…' : 'Interested'}
      </Button>
      <Msg r={r} />
    </div>
  )
}

/** The participant's answer on their Home: show me first to hiring member companies, without my name. */
export function ExchangeOptIn({ slug }: { slug: string }) {
  const [pending, start] = useTransition()
  const [r, setR] = useState<Result | null>(null)
  const answer = (on: boolean) =>
    start(async () => {
      const out = await setMyConsent(slug, 'TALENT_EXCHANGE', on, 'home')
      setR(out.error ? { error: out.error } : { ok: true, message: on ? 'On. Hiring member companies see you first, without your name. Change it any time in Privacy.' : 'Off. You can turn it on any time in Privacy.' })
    })
  if (r?.ok) return <Msg r={r} />
  return (
    <div className={cn('space-y-2', pending && 'cursor-wait')}>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => answer(true)}>
          Yes, show me first
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => answer(false)}>
          Not now
        </Button>
      </div>
      <Msg r={r} />
    </div>
  )
}

/** The organization gives a person 1 or 3 coaching sessions (two choices: two buttons). */
export function GiveCoachingButtons({ slug, memberId, mover }: { slug: string; memberId: string; mover: boolean }) {
  const [pending, start] = useTransition()
  const [r, setR] = useState<Result | null>(null)
  if (r?.ok) return <Msg r={r} />
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">Give coaching:</span>
        {[1, 3].map((n) => (
          <Button key={n} size="sm" variant="outline" disabled={pending} onClick={() => start(async () => setR(await giveMoverCoaching(slug, memberId, n, mover)))}>
            {n === 1 ? '1 session' : `${n} sessions`}
          </Button>
        ))}
      </div>
      <Msg r={r} />
    </div>
  )
}

/** The participant's partner link: they copy it or send it from their own email. NextChapter never sends it. */
export function PartnerInvite({ slug, institutionId }: { slug: string; institutionId: string }) {
  const [pending, start] = useTransition()
  const [r, setR] = useState<(Result & { url?: string; mailto?: string }) | null>(null)
  const [copied, setCopied] = useState(false)
  const shared = (method: 'copy' | 'email') => posthog.capture('household_partner_invited', { institutionId, slug, method })
  if (r?.url) {
    return (
      <div className="space-y-2">
        <label htmlFor="partner-link" className="text-sm font-medium">
          Your partner&apos;s link
        </label>
        <input id="partner-link" readOnly value={r.url} onFocus={(e) => e.currentTarget.select()} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(r.url!)
                setCopied(true)
                shared('copy')
              } catch {
                setR({ ...r, error: 'Couldn’t copy. Select the link and copy it yourself.' })
              }
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button size="sm" variant="outline" nativeButton={false} render={<a href={r.mailto} onClick={() => shared('email')} />}>
            Email it from my account
          </Button>
        </div>
        <Msg r={r.error ? { error: r.error } : null} />
      </div>
    )
  }
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <Button size="sm" disabled={pending} onClick={() => start(async () => setR(await partnerLink(slug)))}>
        {pending ? 'Making your link…' : 'Get my partner’s link'}
      </Button>
      <Msg r={r} />
    </div>
  )
}
