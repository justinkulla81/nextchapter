'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { JOB_SOURCE_PROMPT } from '@/lib/employer/job-source-copy'

type Result = { ok: true; readable: boolean; message: string } | { ok: false; error: string }

/**
 * "Where do you post jobs? Paste your careers page link." Asked once, when an employer claims its page or edits its member profile
 * and we read no jobs for it (src/lib/employer/job-source-ask.ts). The link goes to the automatic readers; no one on staff acts on it.
 */
export function JobSourceAsk({ submit, via, postHref }: { submit: (link: string) => Promise<Result>; via: 'org_claim' | 'member_profile'; postHref?: string }) {
  const [link, setLink] = useState('')
  const [r, setR] = useState<Result | null>(null)
  const [pending, start] = useTransition()
  if (r?.ok) {
    return (
      <div role="status" className="space-y-1 rounded-lg border border-border bg-card p-4 text-sm">
        <p>{r.message}</p>
        {!r.readable && postHref && (
          <a href={postHref} className="font-medium text-primary underline underline-offset-4">
            Post a job
          </a>
        )}
      </div>
    )
  }
  return (
    <form
      className={cn('space-y-2 rounded-lg border border-border bg-card p-4', pending && 'cursor-wait')}
      onSubmit={(e) => {
        e.preventDefault()
        posthog.capture('employer_job_source_submitted', { via })
        start(async () => setR(await submit(link)))
      }}
    >
      <Label htmlFor={`job-source-${via}`} className="font-semibold">
        {JOB_SOURCE_PROMPT}
      </Label>
      <div className="flex flex-wrap gap-2">
        <Input id={`job-source-${via}`} type="url" inputMode="url" placeholder="https://careers.example.com" value={link} onChange={(e) => setLink(e.target.value)} className="min-w-64 flex-1" />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Sending…' : 'Send our jobs link'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">We read your jobs from it automatically and list them here.</p>
      {r && !r.ok && <p role="alert" className="text-sm text-destructive">{r.error}</p>}
    </form>
  )
}
