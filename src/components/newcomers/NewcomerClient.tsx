'use client'

import { useEffect, useId, useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import {
  FIELDS, FIELD_LABELS, HOUSEHOLD_ANSWERS, HOUSING_ANSWERS, LEVEL_LABELS, WORK_ANSWERS, eligibilityFor, type EligibilityAnswers, type NewcomerItem, type PublishedView,
} from '@/lib/newcomers/core'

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
          // Keeps the page's other choices on the address (the Come home page's link and field).
          const q = new URLSearchParams(window.location.search)
          if (code) q.set('from', code)
          else q.delete('from')
          start(() => router.replace(`?${q.toString()}`, { scroll: false }))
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
export type RequestInput = { name: string; email: string; note: string; fromCbsa: string | null; website: string; answers?: EligibilityAnswers | null }

// The mover's "Am I eligible?" answers, shared by the check, the application forms and "Talk to" on the same page.
const EMPTY: EligibilityAnswers = { work: null, housing: null, field: null, household: null }
let answersNow: EligibilityAnswers = EMPTY
const listeners = new Set<() => void>()
const answersStore = {
  get: () => answersNow,
  set: (a: EligibilityAnswers) => {
    answersNow = a
    listeners.forEach((l) => l())
  },
  subscribe: (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}
const useAnswers = () => useSyncExternalStore(answersStore.subscribe, answersStore.get, () => EMPTY)
const answered = (a: EligibilityAnswers) => Object.values(a).some(Boolean)

/** Name, email and a note, plus the answers if the mover gave them. An introduction, or an application for one incentive. */
export function NewcomerIntroForm({ orgName, fromCbsa, action, signedInName, signedInEmail, submitLabel, notePlaceholder }: {
  orgName: string
  orgId: string
  fromCbsa: string | null
  action: (input: RequestInput) => Promise<IntroResult>
  signedInName?: string | null
  signedInEmail?: string | null
  submitLabel?: string
  notePlaceholder?: string
}) {
  const uid = useId()
  const answers = useAnswers()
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
            // newcomer_intro_requested and newcomer_application_sent are captured on the server, with the request id.
            setResult(await action({ name, email, note, fromCbsa, website, answers: answered(answers) ? answers : null }))
          } catch {
            setResult({ ok: false, message: 'That did not go through. Check your connection and try again.' })
          }
        })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${uid}-name`}>Your name</Label>
          <Input id={`${uid}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${uid}-email`}>Email</Label>
          <Input id={`${uid}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required maxLength={200} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${uid}-note`}>What would help? (optional)</Label>
        <Textarea id={`${uid}-note`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder={notePlaceholder ?? 'Your field, when you plan to move, and what you want to know.'} />
      </div>
      {answered(answers) && <p className="text-xs text-muted-foreground">Your answers to &ldquo;Am I eligible?&rdquo; go with it, so {orgName} can answer in one reply.</p>}
      {/* Left empty by people; filled by bots. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor={`${uid}-website`}>Website</label>
        <input id={`${uid}-website`} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending} className={cn('min-h-11', pending && 'cursor-wait')}>
        {pending ? 'Sending…' : submitLabel ?? `Ask ${orgName} for an introduction`}
      </Button>
      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {result.message}
        </p>
      )}
    </form>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: readonly { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Button key={o.key} type="button" size="sm" variant={value === o.key ? 'default' : 'outline'} aria-pressed={value === o.key} onClick={() => onChange(o.key)} className="min-h-9">
            {o.label}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

function ItemCard({ item, why, orgId, orgName, fromCbsa, apply, signedIn }: { item: NewcomerItem; why?: string; orgId: string; orgName: string; fromCbsa: string | null; apply: (resourceId: string, input: RequestInput) => Promise<IntroResult>; signedIn?: { name: string | null; email: string | null } | null }) {
  const [applying, setApplying] = useState(false)
  return (
    <li className="space-y-1 p-4">
      <p className="text-base font-semibold text-ink">
        {item.url ? (
          <IncentiveLink href={item.url} orgId={orgId} itemId={item.id} level={item.level} kind={item.kind}>
            {item.title}
          </IncentiveLink>
        ) : (
          item.title
        )}
      </p>
      {why && <p className="text-sm font-medium text-ink">{why}</p>}
      {item.amount && <p className="text-base text-ink">{item.amount}</p>}
      {item.whoQualifies && <p className="text-sm text-muted-foreground">Who qualifies: {item.whoQualifies}</p>}
      {item.verifiedOn && <p className="text-xs text-muted-foreground">Checked {fmtDay(item.verifiedOn)}</p>}
      {item.acceptsApplications &&
        (applying ? (
          <div className="mt-3 rounded-xl bg-muted/50 p-3">
            <NewcomerIntroForm
              orgName={orgName}
              orgId={orgId}
              fromCbsa={fromCbsa}
              action={(input) => apply(item.id, input)}
              signedInName={signedIn?.name}
              signedInEmail={signedIn?.email}
              submitLabel={`Send my application to ${orgName}`}
              notePlaceholder="Your field, your employer if you have one, and when you plan to move."
            />
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-10"
            onClick={() => {
              posthog.capture('newcomer_application_started', { orgId, resourceId: item.id, fromCbsa })
              setApplying(true)
            }}
          >
            Apply through {orgName}
          </Button>
        ))}
    </li>
  )
}

/**
 * "Resources for newcomers": the published items by level, and "Am I eligible?" above them. After the check the list
 * becomes "You may qualify" (each with why, its who-qualifies text and link) and "Probably not for you" (folded). It never
 * promises: the program decides.
 */
export function NewcomerHelp({ view, items, orgId, orgName, fromCbsa, apply, signedIn }: { view: PublishedView; items: NewcomerItem[]; orgId: string; orgName: string; fromCbsa: string | null; apply: (resourceId: string, input: RequestInput) => Promise<IntroResult>; signedIn?: { name: string | null; email: string | null } | null }) {
  const answers = useAnswers()
  const [checked, setChecked] = useState(false)
  const set = (patch: Partial<EligibilityAnswers>) => answersStore.set({ ...answers, ...patch })
  const result = eligibilityFor(items, answers)
  const card = (i: NewcomerItem, why?: string) => <ItemCard key={i.id} item={i} why={why} orgId={orgId} orgName={orgName} fromCbsa={fromCbsa} apply={apply} signedIn={signedIn} />
  if (view.incentives.length === 0) return <p className="text-base text-muted-foreground">{orgName} has not listed resources for newcomers yet. Ask them below what is on offer for your situation.</p>
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-border bg-white p-5">
        <p className="text-base font-semibold text-ink">Am I eligible?</p>
        <p className="text-sm text-muted-foreground">Four quick questions, plus where you are moving from above. We show what you may qualify for; each program makes the final call.</p>
        <Choice label="Work" value={answers.work} options={WORK_ANSWERS} onChange={(v) => set({ work: v })} />
        <Choice label="Housing" value={answers.housing} options={HOUSING_ANSWERS} onChange={(v) => set({ housing: v })} />
        <div className="space-y-1">
          <Label htmlFor="newcomer-field">Your field</Label>
          <select id="newcomer-field" className="h-10 w-full max-w-md rounded-md border border-border bg-white px-3 text-base" value={answers.field ?? ''} onChange={(e) => set({ field: (e.target.value || null) as EligibilityAnswers['field'] })}>
            <option value="">Choose your field</option>
            {FIELDS.map((f) => (
              <option key={f} value={f}>
                {FIELD_LABELS[f]}
              </option>
            ))}
            <option value="other">Something else</option>
          </select>
        </div>
        <Choice label="People moving with you, you included" value={answers.household} options={HOUSEHOLD_ANSWERS.map((h) => ({ key: h, label: h }))} onChange={(v) => set({ household: v })} />
        <Button
          type="button"
          className="min-h-11"
          disabled={!answered(answers)}
          onClick={() => {
            setChecked(true)
            posthog.capture('newcomer_eligibility_checked', { orgId, fromCbsa, ...answers, mayQualify: result.mayQualify.length, notForYou: result.notForYou.length })
          }}
        >
          Show what I may qualify for
        </Button>
        {!answered(answers) && <p className="text-xs text-muted-foreground">Answer at least one question to see your list.</p>}
      </div>
      {checked ? (
        <div className="space-y-3">
          <p className="text-base font-semibold text-ink" role="status">
            {result.mayQualify.length ? `You may qualify for ${result.mayQualify.length} of ${result.mayQualify.length + result.notForYou.length}` : 'None of these look like a fit from your answers'}
          </p>
          {result.mayQualify.length > 0 && <ul className="divide-y divide-border rounded-2xl border border-border bg-white">{result.mayQualify.map((m) => card(m.item, m.why))}</ul>}
          {result.notForYou.length > 0 && (
            <details className="rounded-2xl border border-border bg-white">
              <summary className="cursor-pointer p-4 text-sm font-medium text-brand">Probably not for you ({result.notForYou.length})</summary>
              <ul className="divide-y divide-border border-t border-border">{result.notForYou.map((m) => card(m.item, m.why))}</ul>
            </details>
          )}
          <p className="text-xs text-muted-foreground">This is a guide from your answers, not a decision. Each program checks its own rules.</p>
        </div>
      ) : (
        view.incentives.map((g) => (
          <div key={g.level} className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{LEVEL_LABELS[g.level]}</h3>
            <ul className="divide-y divide-border rounded-2xl border border-border bg-white">{g.items.map((i) => card(i))}</ul>
          </div>
        ))
      )}
    </div>
  )
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
