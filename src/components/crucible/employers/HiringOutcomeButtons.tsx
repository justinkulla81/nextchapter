'use client'

import { useState, useTransition } from 'react'
import { setCrucibleHiringOutcome } from '@/app/noexperience/employers/(app)/candidates/actions'
import { HIRING_OUTCOME_OPTIONS, type HiringOutcomeValue } from '@/lib/crucible/employers/candidate-filters'
import { cn } from '@/lib/utils'

// Three adjacent buttons. Clicking the current one clears it.
export function HiringOutcomeButtons({
  sessionId,
  contestId,
  initial,
}: {
  sessionId: string
  contestId?: string
  initial: HiringOutcomeValue | null
}) {
  const [status, setStatus] = useState<HiringOutcomeValue | null>(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function choose(value: HiringOutcomeValue) {
    setError(null)
    startTransition(async () => {
      const result = await setCrucibleHiringOutcome(sessionId, value, contestId)
      if ('error' in result) setError(result.error)
      else setStatus(result.status)
    })
  }

  return (
    <div className={cn(pending && 'cursor-wait')} aria-busy={pending}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="What happened with this candidate">
        {HIRING_OUTCOME_OPTIONS.map((o) => {
          const active = status === o.value
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              disabled={pending}
              onClick={() => choose(o.value)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm disabled:cursor-wait',
                active ? 'border-foreground bg-foreground text-background' : 'border-border bg-white text-foreground'
              )}
            >
              {active ? `✓ ${o.label}` : o.label}
            </button>
          )
        })}
      </div>
      <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
        {error ?? (pending ? 'Saving…' : status ? 'Saved. Click it again to clear.' : 'Only you see this. It helps us show which scores predict a good hire.')}
      </p>
    </div>
  )
}
