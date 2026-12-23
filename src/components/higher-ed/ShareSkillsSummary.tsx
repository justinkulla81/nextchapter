'use client'

// "Share with an employer" (Talent › Skills): pick a member employer, get a read-only link and text to copy with the no-names
// summary. On a demo the button is shown disabled, with a one-line reason and the sample the employer would see.

import { useActionState, useState } from 'react'
import posthog from 'posthog-js'
import { SubmitButton } from '@/components/ui/submit-button'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { CopyButton } from '@/components/ui/copy-button'
import { shareSkillsSummary, type ShareResult } from '@/app/i/[slug]/(portal)/skills-share-actions'

type Company = { id: string; name: string; hiring: boolean }

export function ShareSkillsSummary({ slug, institutionId, companies, disabledWhy, sample }: { slug: string; institutionId: string; companies: Company[]; disabledWhy: string | null; sample: string | null }) {
  const [state, action] = useActionState<ShareResult, FormData>(shareSkillsSummary.bind(null, slug), undefined)
  const [picked, setPicked] = useState(companies[0]?.id ?? '')
  const noCompanies = companies.length === 0
  const why = disabledWhy ?? (noCompanies ? 'Add a member employer under Employers first; the summary is made for one of them.' : null)
  return (
    <section aria-labelledby="share-employer" className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 id="share-employer" className="text-base font-semibold">Share with an employer</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A one-page summary for a member employer: your candidates&apos; top skills and how many have each, how many are moving here or open to a move. No names; any group under 5 reads “&lt;5”. They ask for introductions, and each person says yes first.
        </p>
      </div>
      <form action={action} className="space-y-3">
        <input type="hidden" name="companyId" value={picked} />
        {!noCompanies && (
          <div className="space-y-1">
            <Label htmlFor="share-company">For</Label>
            {companies.length >= 5 ? (
              <select id="share-company" className="h-9 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm" value={picked} onChange={(e) => setPicked(e.target.value)} disabled={!!why}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}{c.hiring ? ' (hiring)' : ''}</option>)}
              </select>
            ) : (
              <div id="share-company" className="flex flex-wrap gap-2">
                {companies.map((c) => (
                  <button key={c.id} type="button" aria-pressed={picked === c.id} disabled={!!why} onClick={() => setPicked(c.id)} className={cn('rounded-md border px-3 py-1.5 text-sm', picked === c.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton disabled={!!why} aria-describedby={why ? 'share-why' : undefined} pendingLabel="Making the summary…">Share with an employer</SubmitButton>
          {why && <span id="share-why" className="text-xs text-muted-foreground">{why}</span>}
        </div>
        {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        {state?.message && <p role="status" className="text-sm text-muted-foreground">{state.message}</p>}
        {state?.url && state.text && (
          <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
            <p className="break-all"><a href={state.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{state.url}</a></p>
            <pre className="whitespace-pre-wrap font-sans text-sm">{state.text}</pre>
            <div className="flex flex-wrap gap-3">
              <CopyButton text={state.url} label="Copy the link" onCopy={() => posthog.capture('skills_summary_copied', { institutionId, employerId: picked, what: 'link' })} />
              <CopyButton text={state.text} label="Copy the text" onCopy={() => posthog.capture('skills_summary_copied', { institutionId, employerId: picked, what: 'text' })} />
            </div>
          </div>
        )}
      </form>
      {sample && (
        <div className="space-y-1 rounded-md border border-dashed border-border p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sample</p>
          <pre className="whitespace-pre-wrap font-sans text-sm">{sample}</pre>
        </div>
      )}
    </section>
  )
}
