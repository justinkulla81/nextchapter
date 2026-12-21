'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { saveJobApprovalSetting, type HubResult } from '@/app/i/[slug]/(portal)/hub-actions'

/** The organization's job approval setting (src/lib/workforce/job-approval.ts): two buttons, off by default. */
export function JobApprovalSetting({ slug, institutionId, autoApproveMembers, readOnly }: { slug: string; institutionId: string; autoApproveMembers: boolean; readOnly: boolean }) {
  const [on, setOn] = useState(autoApproveMembers)
  const [r, setR] = useState<HubResult>(undefined)
  const [pending, start] = useTransition()
  const choose = (next: boolean) => {
    if (next === on || readOnly) return
    posthog.capture('job_approval_setting_clicked', { institutionId, autoApproveMembers: next })
    start(async () => {
      const res = await saveJobApprovalSetting(slug, next)
      setR(res)
      if (res?.ok) setOn(next)
    })
  }
  return (
    <section aria-labelledby="ej-approval" className={cn('space-y-2 rounded-lg border border-border bg-card p-4', pending && 'cursor-wait')}>
      <h2 id="ej-approval" className="text-base font-semibold">
        Job approval
      </h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Jobs from member companies">
        <Button type="button" size="sm" variant={!on ? 'default' : 'outline'} aria-pressed={!on} disabled={pending || readOnly} onClick={() => choose(false)}>
          Review every job
        </Button>
        <Button type="button" size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} disabled={pending || readOnly} onClick={() => choose(true)}>
          Member companies skip my review
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {on
          ? 'Jobs from a company that is a current member go straight to NextChapter’s check, then live. Every other employer’s job still waits for you.'
          : 'You look at every employer’s job first.'}
        {readOnly ? ' Read-only seat: an admin can change this.' : ''}
      </p>
      {r?.error && <p role="alert" className="text-xs text-destructive">{r.error}</p>}
      {r?.ok && r.message && <p role="status" className="text-xs text-muted-foreground">{r.message}</p>}
    </section>
  )
}
