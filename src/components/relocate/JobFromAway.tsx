'use client'

import { useState } from 'react'
import { posthog } from '@/lib/posthog/client'
import { FromAway } from '@/components/relocate/FromAway'
import type { FromAwayHelp } from '@/lib/relocate/from-away'

// On a job page, for a job in a city the member does not live in: one line under "What to do next" that opens the help
// for applying from out of town. Collapsed, so the page keeps its one headline and one primary action (Apply).

export function JobFromAway({ help }: { help: FromAwayHelp }) {
  const [open, setOpen] = useState(false)
  return (
    <details
      className="rounded-xl bg-muted/60 p-3"
      onToggle={(e) => {
        const isOpen = (e.currentTarget as HTMLDetailsElement).open
        setOpen(isOpen)
        if (isOpen) posthog.capture('relocation_from_away_opened', { source: 'job_page', jobId: help.job?.id ?? null, city: `${help.city}, ${help.st}` })
      }}
    >
      <summary className="cursor-pointer text-base text-ink">
        <span className="font-semibold">This job is in {help.city}{help.homeName ? `. You live in ${help.homeName}` : ''}.</span>{' '}
        <span className="font-medium text-brand underline underline-offset-4">How to apply from out of town</span>
      </summary>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">On-site roles often screen out applicants from far away before a person reads the résumé. These keep you in the running.</p>
          <FromAway help={help} localHelp={help.help} source="job_page" />
        </div>
      )}
    </details>
  )
}
