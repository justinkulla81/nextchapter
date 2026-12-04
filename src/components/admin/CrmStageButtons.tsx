'use client'

import { useState, useTransition } from 'react'
import { moveOpportunityStage } from '@/app/support/admin/(portal)/crm/actions'

// The pipeline page sets a deal's stage with buttons, one per stage; All leads keeps the dropdown (owner's calls, 2026-12-04, the first over the 5+ options →
// dropdown rule: a click beats opening a menu when moving deals down a list). The current stage is pressed. The server action
// logs the activity and fires crm_stage_changed.
export function CrmStageButtons({
  opportunityId, stageId, stages, label,
}: {
  opportunityId: string
  stageId: string
  stages: { id: string; label: string }[]
  label: string
}) {
  const [current, setCurrent] = useState(stageId)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function move(next: string) {
    if (next === current || pending) return
    const before = current
    setCurrent(next)
    setError(null)
    start(async () => {
      try {
        await moveOpportunityStage(opportunityId, next)
      } catch {
        setCurrent(before)
        setError('The stage did not change. Try again, or reload the page.')
      }
    })
  }

  return (
    <div className={pending ? 'cursor-wait' : ''}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {stages.map((s) => {
          const on = s.id === current
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              onClick={() => move(s.id)}
              className={`rounded border px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                on
                  ? 'border-foreground bg-foreground font-medium text-background'
                  : 'border-input bg-transparent text-foreground hover:bg-muted'
              } ${pending ? 'cursor-wait' : 'cursor-pointer'}`}
            >
              {s.label}
            </button>
          )
        })}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  )
}
