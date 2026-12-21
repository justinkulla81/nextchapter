'use client'

import { useState } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { HOUSEHOLDS, INTENTS, LIVED_BEFORE, RELOCATION_FIELDS, TIMINGS, type Household, type Intent, type LivedBefore, type Timing } from '@/lib/regions/relocation-intent'
import { cn } from '@/lib/utils'

// The Where step's one extra question for people who signed up from a regional board or a region's campaign link: are you moving
// here, when, who with, and have they lived here before (a returner on a yes). Optional (skip by leaving it), adjacent buttons, and "when", "who" and "lived here before" appear only after a yes or maybe.
// The answers post with the Where form as hidden fields (src/app/onboarding/bundle-actions.ts, submitWhere).
export function RelocationIntentAsk({ region, regionName, orgName, initialIntent = null }: { region: string; regionName: string; orgName: string; initialIntent?: Intent | null }) {
  const posthog = usePostHog()
  const [intent, setIntent] = useState<Intent | null>(initialIntent)
  const [timing, setTiming] = useState<Timing | null>(null)
  const [household, setHousehold] = useState<Household | null>(null)
  const [livedBefore, setLivedBefore] = useState<LivedBefore | null>(null)
  const chose = (question: 'intent' | 'timing' | 'household', value: string) => posthog?.capture('relocation_intent_option_chosen', { region, question, value })
  const moving = intent === 'yes' || intent === 'maybe'
  return (
    <fieldset className="space-y-4 rounded-xl border border-border bg-white p-4">
      <legend className="px-1 text-base font-semibold text-ink">Planning to move to {regionName}?</legend>
      <p className="-mt-2 text-sm text-muted-foreground">
        Optional. It puts jobs there within reach for you. {orgName} sees only totals of people moving, never your name, unless you choose to share it later in your privacy settings.
      </p>
      <input type="hidden" name={RELOCATION_FIELDS.intent} value={intent ?? ''} />
      <input type="hidden" name={RELOCATION_FIELDS.timing} value={moving ? timing ?? '' : ''} />
      <input type="hidden" name={RELOCATION_FIELDS.household} value={moving ? household ?? '' : ''} />
      <input type="hidden" name={RELOCATION_FIELDS.livedBefore} value={moving ? livedBefore ?? '' : ''} />
      <Choices label={`Moving to ${regionName}`} options={INTENTS} value={intent} onChange={(v) => { setIntent(v); chose('intent', v) }} />
      {moving && (
        <>
          <Choices label="When" options={TIMINGS} value={timing} onChange={(v) => { setTiming(v); chose('timing', v) }} />
          <Choices label="Who is moving" options={HOUSEHOLDS} value={household} onChange={(v) => { setHousehold(v); chose('household', v) }} />
          <Choices
            label={`Have you lived in the ${regionName} area before?`}
            options={LIVED_BEFORE}
            value={livedBefore}
            onChange={(v) => { setLivedBefore(v); posthog?.capture('region_returner_answered', { regionSlug: region, answer: v }) }}
          />
        </>
      )}
    </fieldset>
  )
}

function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T | null; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="text-sm font-medium text-ink">{label}</p>
      <div role="group" aria-label={label} className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold',
              value === o.value ? 'border-ink bg-ink text-white' : 'border-border bg-white text-ink hover:bg-muted',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
