'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

type OptIn = (intent: string) => Promise<{ ok: true; next: string } | { ok: false; error: string }>

const PLANS = [
  { value: 'yes', label: 'I plan to move' },
  { value: 'maybe', label: 'I’m thinking about it' },
] as const

// "Let <org> help with my move" (src/lib/regions/relocation-prompt.ts): how sure they are (two adjacent buttons, "thinking about it"
// first chosen as the safer answer), then the one primary action. The server records the opt-in; this only reports the click.
export function SuggestedOptIn({ orgName, region, source, action, preview = false }: { orgName: string; region: string; source: string; action: OptIn; preview?: boolean }) {
  const router = useRouter()
  const [plan, setPlan] = useState<'yes' | 'maybe'>('maybe')
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className={cn('space-y-3', pending && 'cursor-wait')}>
      <div role="radiogroup" aria-label="How sure are you about moving?" className="flex flex-wrap gap-2">
        {PLANS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={plan === p.value}
            onClick={() => setPlan(p.value)}
            className={cn('h-10 rounded-full border-2 px-4 text-sm font-medium', plan === p.value ? 'border-ink text-ink' : 'border-border text-muted-foreground hover:border-ink/40')}
          >
            {p.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            posthog.capture('relocation_prompt_help_pressed', { region, source, plan })
            if (preview) return
            const r = await action(plan)
            if (!r.ok) setError(r.error)
            else router.push(r.next)
          })
        }
        className="inline-flex h-12 items-center rounded-full bg-action px-8 text-base font-semibold text-action-foreground hover:brightness-95 disabled:cursor-wait disabled:opacity-80"
      >
        {pending ? 'Opening your privacy choices…' : `Let ${orgName} help with my move`}
      </button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** "Not interested in <region>": remembered for good, then back to Home. */
export function SuggestedNotInterested({ label, region, source, action, preview = false }: { label: string; region: string; source: string; action: () => Promise<{ ok: boolean }>; preview?: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [done, setDone] = useState(false)
  if (done) return <p role="status" className="text-sm text-muted-foreground">Got it. We won’t suggest it again.</p>
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          posthog.capture('relocation_prompt_not_interested_pressed', { region, source })
          if (!preview) await action().catch(() => null)
          setDone(true)
          if (!preview) router.push('/dashboard')
        })
      }
      className={cn('text-sm font-medium text-brand underline underline-offset-4', pending && 'cursor-wait')}
    >
      {label}
    </button>
  )
}
