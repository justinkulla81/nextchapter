'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { SubmitButton } from '@/components/ui/submit-button'
import { Label } from '@/components/ui/label'
import { importGrantLeads, type LeadImportResult } from '@/app/i/[slug]/(portal)/grant-lead-actions'
import { FileInput } from '@/components/ui/file-input'

/** The state grant report's periods as adjacent buttons (three choices), each counted when opened. */
/** `base`: the report's address; the period is added as `gp`. */
export function GrantPeriodLinks({ periods, base, institutionId }: { periods: { key: string; label: string; active: boolean }[]; base: string; institutionId: string }) {
  return (
    <div role="group" aria-label="Report period" className="inline-flex flex-wrap rounded-md border border-border">
      {periods.map((p, i) => (
        <Link
          key={p.key}
          href={`${base}${base.includes('?') ? '&' : '?'}gp=${encodeURIComponent(p.key)}`}
          aria-current={p.active ? 'page' : undefined}
          onClick={() => posthog.capture('grant_report_period_viewed', { institutionId, period: p.key })}
          className={cn('px-3 py-1.5 text-sm', i && 'border-l border-border', p.active ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}
        >
          {p.label.split(':')[0]}
        </Link>
      ))}
    </div>
  )
}

/** Staff only: a CSV of leads from another source (the ad agency's form). */
export function LeadImportForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<LeadImportResult, FormData>(importGrantLeads.bind(null, slug), undefined)
  const [source, setSource] = useState<'agency' | 'other'>('agency')
  return (
    <form action={action} className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <p className="text-sm font-medium">Import leads from another source</p>
        <p className="text-xs text-muted-foreground">
          A CSV with the columns email, name (optional), state, target job or audience, consent (yes or no) and source. Each address counts
          once across every source. Rows without consent are kept but are not leads; shared mailboxes such as info@ are refused.
        </p>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Where are these leads from?</legend>
        <input type="hidden" name="source" value={source} />
        <div className="flex gap-2">
          {(['agency', 'other'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={source === s} onClick={() => setSource(s)} className={cn('rounded-md border px-3 py-1.5 text-sm', source === s ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}>
              {s === 'agency' ? 'Ad agency' : 'Other'}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="lead-file">CSV file</Label>
        <FileInput bare id="lead-file" name="file" kind="csv" maxBytes={2_000_000} accept=".csv,text/csv" required className="block text-sm" />
      </div>
      <SubmitButton pendingLabel="Importing…">Import leads</SubmitButton>
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state?.ok && (
        <div role="status" className="space-y-1 text-sm">
          <p>{state.message}</p>
          {!!state.errors?.length && (
            <ul className="list-disc pl-5 text-xs text-muted-foreground">
              {state.errors.map((e) => <li key={e.line}>Line {e.line}: {e.message}</li>)}
            </ul>
          )}
        </div>
      )}
    </form>
  )
}
