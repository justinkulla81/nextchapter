'use client'

import { useActionState, useState } from 'react'
import { uploadResume, type FormState } from '@/app/dashboard/resume/actions'
import { startResumeUpload } from '@/app/onboarding/resume-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { NewNarrativeForm } from '@/components/dashboard/portfolio/NarrativeManager'
import { ExistingAccountNotice } from '@/components/auth/ExistingAccountNotice'
import { InlineLoadingState } from '@/components/ui/spinner'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import { useSaveSucceeded } from '@/components/dashboard/RetuneMoment'
import { ResumeReadback } from '@/components/dashboard/ResumeReadback'

const NEW_NARRATIVE_VALUE = '__new__'
const NONE_VALUE = '__none__'

export interface ResumeUploadNarrativeOption {
  id: string
  label: string
}

export function ResumeUploadForm({
  narratives = [],
  showNarrativePicker = true,
  resumeBookOptIn = true,
  redesign = false,
  background = false,
  initialError,
  flow,
}: {
  /** The hireability page: the upload marks the profile as résumé-first (startResumeUpload reads it). */
  flow?: 'hireability'
  narratives?: ResumeUploadNarrativeOption[]
  // Off during onboarding (see /onboarding/resume) — a brand-new candidate
  // can't have a narrative yet at that step, so offering "align to a
  // narrative" (including "+ New narrative") there is a dead-end option,
  // not a real choice.
  showNarrativePicker?: boolean
  // Current CandidateProfile.resumeBookOptIn — defaults true since a
  // brand-new onboarding visitor has no profile yet to read this from, and
  // true is also the schema default every new profile gets anyway.
  resumeBookOptIn?: boolean
  /** Redesigned page: a titled section, no box, no green file button, and a reason beside the disabled Upload. */
  redesign?: boolean
  /**
   * Onboarding: the upload returns as soon as the file is stored and the résumé is read afterwards, while the page
   * shows its progress (startResumeUpload). Off on the dashboard, which reads the result straight away.
   */
  background?: boolean
  /** Why the last upload was turned down (for example, not a résumé), shown above the button. */
  initialError?: string
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(background ? startResumeUpload : uploadResume, undefined)
  const [hasFile, setHasFile] = useState(false)
  const [narrativeChoice, setNarrativeChoice] = useState<string>(NONE_VALUE)
  const [creatingNarrative, setCreatingNarrative] = useState(false)
  // After an upload on the dashboard (not onboarding, which has its own confirm screen): the read-back.
  const uploads = useSaveSucceeded(pending, !!state?.error)

  if (state?.existingAccountFound) {
    return <ExistingAccountNotice needsPassword={false} />
  }

  if (state?.existingAccountNeedsPassword) {
    return <ExistingAccountNotice needsPassword email={state.existingAccountEmail} />
  }

  const selectedNarrativeId = narrativeChoice === NONE_VALUE || narrativeChoice === NEW_NARRATIVE_VALUE ? '' : narrativeChoice

  // Passed explicitly so <SelectValue> resolves the label synchronously —
  // without it, Base UI's Select.Value falls back to the raw item value
  // (e.g. "__none__") until the popup content has mounted once.
  const narrativeSelectItems = [
    { value: NONE_VALUE, label: 'None' },
    ...narratives.map((n) => ({ value: n.id, label: n.label })),
    { value: NEW_NARRATIVE_VALUE, label: '+ New narrative' },
  ]

  return (
    <>
      <form
        action={formAction}
        className={cn(
          redesign ? 'space-y-4' : 'space-y-4 rounded-lg border border-border p-4',
          pending && 'cursor-progress [&_*]:cursor-progress'
        )}
      >
        {flow && <input type="hidden" name="flow" value={flow} />}
        {redesign && (
          <div className="space-y-1">
            <h2 className="font-display text-xl font-semibold text-ink">Upload a résumé</h2>
            <p className="max-w-2xl text-base text-muted-foreground">We read it, say what to fix, and keep it as a version you can tailor.</p>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="file" className={cn(redesign && 'text-base text-ink')}>Upload your resume (PDF or DOCX, up to 10MB)</Label>
          {/* The "Choose File" pseudo-button (the input's ::file-selector-button)
              starts green — the one thing to do — and turns gray once a file is
              picked, handing the "next action" spotlight to the Upload button
              below instead. */}
          <Input
            id="file"
            name="file"
            type="file"
            accept=".pdf,.docx"
            required
            disabled={pending}
            onChange={(e) => setHasFile(e.target.files !== null && e.target.files.length > 0)}
            className={cn(
              !hasFile && !redesign && 'file:bg-success file:text-white hover:file:bg-success-hover',
              redesign && 'h-11 text-base',
              pending && 'file:cursor-progress'
            )}
          />
        </div>

        {showNarrativePicker && (
          <>
            <div className="space-y-2">
              <Label htmlFor="narrativeChoice" className={cn(redesign && 'text-base text-ink')}>Align to a narrative (optional)</Label>
              <p className={redesign ? 'max-w-2xl text-base text-muted-foreground' : 'text-xs text-muted-foreground'}>
                Pick one of your narratives and the analysis will ground its suggestions in that story —
                e.g. flagging spots where the resume&apos;s framing doesn&apos;t match it.
              </p>
              <Select
                name="narrativeChoiceDisplay"
                items={narrativeSelectItems}
                value={narrativeChoice}
                onValueChange={(value) => {
                  const next = value ?? NONE_VALUE
                  setNarrativeChoice(next)
                  setCreatingNarrative(next === NEW_NARRATIVE_VALUE)
                }}
              >
                <SelectTrigger id="narrativeChoice" disabled={pending}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>None</SelectItem>
                  {narratives.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.label}
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_NARRATIVE_VALUE}>+ New narrative</SelectItem>
                </SelectContent>
              </Select>
              <input type="hidden" name="narrativeId" value={selectedNarrativeId} />
            </div>

            {creatingNarrative && (
              <NewNarrativeForm
                defaultOpen
                onCreated={(id) => {
                  setCreatingNarrative(false)
                  setNarrativeChoice(id ?? NONE_VALUE)
                }}
              />
            )}
          </>
        )}

        <div className="flex items-start gap-2">
          <Checkbox
            id="includeInResumeBook"
            name="includeInResumeBook"
            value="on"
            defaultChecked={resumeBookOptIn}
          />
          <Label htmlFor="includeInResumeBook" className={cn('font-normal', redesign && 'items-start text-base leading-snug text-ink')}>
            Include my resume in the Resume Book, so recruiters and hiring managers can find it.
            You can change this any time in Privacy Settings.
          </Label>
        </div>

        {(state?.error ?? initialError) && <p className={redesign ? 'text-base text-destructive' : 'text-sm text-destructive'}>{state?.error ?? initialError}</p>}

        <Button type="submit" disabled={pending || !hasFile} variant={hasFile ? (redesign ? 'default' : 'success') : 'secondary'}>
          {pending ? (background ? 'Uploading…' : 'Uploading and analyzing…') : 'Upload resume'}
        </Button>
        {redesign && !hasFile && !pending && <p className="text-base text-muted-foreground">Choose a file above to turn on Upload.</p>}
        {pending && <InlineLoadingState label={background ? 'Uploading your résumé…' : 'This takes a few seconds — analyzing your resume…'} />}
        {background && <SpinnerCursor active={pending} />}
      </form>
      {showNarrativePicker && uploads > 0 && !pending && <ResumeReadback key={uploads} />}
    </>
  )
}
