'use client'

import { useActionState, useState } from 'react'
import { approveCrucibleContestBrief, draftCrucibleContestBrief } from '@/app/noexperience/employers/(app)/contests/actions'
import { CONTEST_BRIEF_DRAFT_LIMIT, CONTEST_CRITERIA_MAX, type CrucibleContestBrief } from '@/lib/crucible/employers/contest-brief'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SubmitButton } from '@/components/ui/submit-button'

// Step one: the AI turns the pasted problem into a brief and rubric.
export function ContestBriefDraftButton({
  contestId,
  draftsUsed,
  redraft,
}: {
  contestId: string
  draftsUsed: number
  redraft?: boolean
}) {
  const [state, formAction] = useActionState(async () => draftCrucibleContestBrief(contestId), undefined)
  const left = CONTEST_BRIEF_DRAFT_LIMIT - draftsUsed

  if (left <= 0) {
    return <p className="text-sm text-muted-foreground">No AI drafts left for this contest. Edit the brief by hand.</p>
  }

  return (
    <form action={formAction} className="space-y-2">
      <SubmitButton variant={redraft ? 'outline' : 'default'} pendingLabel="Drafting… about 30 seconds">
        {redraft ? `Redraft with AI (${left} left)` : 'Draft a scored brief with AI'}
      </SubmitButton>
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}

// Step two: the employer edits the draft and approves it. Approval turns
// on scoring for every entry.
export function ContestBriefEditor({ contestId, brief }: { contestId: string; brief: CrucibleContestBrief }) {
  const [state, formAction] = useActionState(approveCrucibleContestBrief.bind(null, contestId), undefined)
  const [rows, setRows] = useState(brief.criteria.length)

  return (
    <form action={formAction} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="brief">What candidates read</Label>
        <Textarea id="brief" name="brief" rows={8} defaultValue={brief.brief} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-2">
          <Label htmlFor="deliverable">What they hand in</Label>
          <Textarea id="deliverable" name="deliverable" rows={2} defaultValue={brief.deliverable} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="timeGuide">Time it should take</Label>
          <Input id="timeGuide" name="timeGuide" defaultValue={brief.timeGuide} maxLength={80} />
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">How entries are scored</legend>
        <p className="text-xs text-muted-foreground">
          Candidates see the criteria names. Weights are scaled to add up to 100. Clear a row to drop it.
        </p>
        {Array.from({ length: rows }, (_, i) => {
          const c = brief.criteria[i]
          return (
            <div key={i} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_6rem]">
              <div className="space-y-1">
                <Label htmlFor={`criterion-${i}-name`}>Criterion {i + 1}</Label>
                <Input id={`criterion-${i}-name`} name={`criterion-${i}-name`} defaultValue={c?.name ?? ''} maxLength={80} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`criterion-${i}-weight`}>Weight</Label>
                <Input
                  id={`criterion-${i}-weight`}
                  name={`criterion-${i}-weight`}
                  type="number"
                  min={0}
                  max={100}
                  defaultValue={c?.weight ?? 20}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`criterion-${i}-lookFor`}>What a strong answer does</Label>
                <Textarea id={`criterion-${i}-lookFor`} name={`criterion-${i}-lookFor`} rows={2} defaultValue={c?.lookFor ?? ''} />
              </div>
            </div>
          )
        })}
        {rows < CONTEST_CRITERIA_MAX && (
          <button type="button" className="text-sm font-medium text-primary underline underline-offset-4" onClick={() => setRows(rows + 1)}>
            Add a criterion
          </button>
        )}
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="strongAnswer">What a strong answer contains (one per line, only you see this)</Label>
        <Textarea id="strongAnswer" name="strongAnswer" rows={4} defaultValue={brief.strongAnswer.join('\n')} />
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <SubmitButton pendingLabel="Saving…">Approve the brief</SubmitButton>
    </form>
  )
}
