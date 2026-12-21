'use client'

import { useState, useTransition } from 'react'
import { reportCrucibleEmployed } from '@/app/noexperience/actions'
import { cn } from '@/lib/utils'

// "I got a job": one click, recorded on this attempt (crucible_employment_reported fires on the server).
export function CrucibleEmployedReport({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')
  const [pending, start] = useTransition()
  if (state === 'done') return <span role="status" className="text-muted-foreground">Congratulations, and thanks for telling us.</span>
  return (
    <span className={cn(pending && 'cursor-wait')}>
      <button
        type="button"
        disabled={pending}
        className="text-primary underline underline-offset-4"
        onClick={() =>
          start(async () => {
            try {
              await reportCrucibleEmployed(sessionId)
              setState('done')
            } catch {
              setState('error')
            }
          })
        }
      >
        {pending ? 'Saving…' : 'I got a job'}
      </button>
      {state === 'error' && <span role="alert" className="ml-2 text-destructive">That didn&apos;t save. Try again.</span>}
    </span>
  )
}
