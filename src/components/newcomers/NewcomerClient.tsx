'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

/** Fires newcomer_page_viewed once per page view and choice of city. */
export function NewcomerPageViewed({ orgId, fromCbsa, published }: { orgId: string; fromCbsa: string | null; published: number }) {
  useEffect(() => {
    posthog.capture('newcomer_page_viewed', { orgId, fromCbsa, published })
  }, [orgId, fromCbsa, published])
  return null
}

/** "Where are you moving from?": a searchable list of metro areas; choosing one reloads the comparison. */
export function FromCityPicker({ options, value, orgId }: { options: { code: string; name: string }[]; value: string | null; orgId: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      <Label htmlFor="newcomer-from">Where are you moving from?</Label>
      <select
        id="newcomer-from"
        className="h-11 w-full max-w-md rounded-md border border-border bg-white px-3 text-base"
        value={value ?? ''}
        disabled={pending}
        onChange={(e) => {
          const code = e.target.value
          posthog.capture('newcomer_from_city_chosen', { orgId, fromCbsa: code || null })
          start(() => router.replace(code ? `?from=${code}` : '?', { scroll: false }))
        }}
      >
        <option value="">Choose your metro area</option>
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  )
}

export function IncentiveLink({ href, orgId, itemId, level, kind, children }: { href: string; orgId: string; itemId: string; level: string; kind: string; children: React.ReactNode }) {
  return (
    <TrackedLink href={href} event="newcomer_incentive_clicked" properties={{ orgId, itemId, level, kind }} rel="nofollow" prefetch={false} className="font-medium text-brand underline underline-offset-4">
      {children}
    </TrackedLink>
  )
}

export type IntroResult = { ok: boolean; message: string }

/** "Talk to <org>": name, email and a note. Goes to the organization's staff as a to-do. */
export function NewcomerIntroForm({ orgName, fromCbsa, action, signedInName, signedInEmail }: {
  orgName: string
  orgId: string
  fromCbsa: string | null
  action: (input: { name: string; email: string; note: string; fromCbsa: string | null; website: string }) => Promise<IntroResult>
  signedInName?: string | null
  signedInEmail?: string | null
}) {
  const [name, setName] = useState(signedInName ?? '')
  const [email, setEmail] = useState(signedInEmail ?? '')
  const [note, setNote] = useState('')
  const [website, setWebsite] = useState('')
  const [result, setResult] = useState<IntroResult | null>(null)
  const [pending, start] = useTransition()
  if (result?.ok) {
    return (
      <p role="status" className="rounded-xl bg-emerald-50 p-4 text-base text-emerald-900">
        {result.message}
      </p>
    )
  }
  return (
    <form
      className={cn('space-y-3', pending && 'cursor-wait')}
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          setResult(null)
          try {
            const r = await action({ name, email, note, fromCbsa, website })
            // newcomer_intro_requested is captured on the server, with the request id.
            setResult(r)
          } catch {
            setResult({ ok: false, message: 'That did not go through. Check your connection and try again.' })
          }
        })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="intro-name">Your name</Label>
          <Input id="intro-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="intro-email">Email</Label>
          <Input id="intro-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={200} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="intro-note">What would help? (optional)</Label>
        <Textarea id="intro-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder="Your field, when you plan to move, and what you want to know." />
      </div>
      {/* Left empty by people; filled by bots. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="intro-website">Website</label>
        <input id="intro-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending} className={cn('min-h-11', pending && 'cursor-wait')}>
        {pending ? 'Sending…' : `Ask ${orgName} for an introduction`}
      </Button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {result.message}
        </p>
      )}
    </form>
  )
}
