'use client'

import { useActionState, useRef, useState, type DragEvent } from 'react'
import { FileText, Upload } from 'lucide-react'
import { startResumeUpload } from '@/app/onboarding/resume-actions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { posthog } from '@/lib/posthog/client'
import { resumeFileProblem } from '@/lib/resume/upload-file'
import { cn } from '@/lib/utils'

type State = Awaited<ReturnType<typeof startResumeUpload>>

// A dropped connection rejects the call; without this the whole page is replaced by the error screen and the chosen file is lost.
async function upload(prev: State, formData: FormData): Promise<State> {
  let result: State
  try {
    result = await startResumeUpload(prev, formData)
  } catch {
    result = { error: 'The upload did not go through. Check your connection and try again.' }
  }
  if (result?.error) posthog.capture('hireability_upload_failed', { reason: result.error })
  return result
}

/**
 * The résumé upload on the hireability page: choose a file, then "Get my score". One orange button at a time. The Résumé Book choice
 * comes up with the button, before anything is sent.
 */
export function HireabilityUpload({ resumeBookOptIn, initialError }: { resumeBookOptIn: boolean; initialError?: string }) {
  const [state, formAction, pending] = useActionState<State, FormData>(upload, undefined)
  const [file, setFile] = useState<{ name: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function take(chosen: File | undefined, method: 'picker' | 'drop') {
    if (!chosen) return
    const why = resumeFileProblem(chosen)
    setProblem(why)
    setFile(why ? null : { name: chosen.name })
    if (why && inputRef.current) inputRef.current.value = ''
    posthog.capture('hireability_file_chosen', { method, accepted: !why, fileType: chosen.name.split('.').pop()?.toLowerCase(), sizeKb: Math.round(chosen.size / 1024) })
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (pending || !e.dataTransfer.files.length || !inputRef.current) return
    inputRef.current.files = e.dataTransfer.files
    take(e.dataTransfer.files[0], 'drop')
  }

  const error = problem ?? (pending ? null : (state?.error ?? (file ? null : initialError)))

  return (
    <form
      action={formAction}
      // React resets a form after its action; the chosen file must survive a failed upload.
      onReset={(e) => e.preventDefault()}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn('rounded-3xl border-2 border-dashed border-border bg-white p-6 sm:p-8', dragging && 'border-brand', pending && 'cursor-progress [&_*]:cursor-progress')}
    >
      <input type="hidden" name="flow" value="hireability" />
      <input
        ref={inputRef}
        id="hireability-file"
        name="file"
        type="file"
        accept=".pdf,.docx"
        aria-describedby="hireability-file-help"
        onChange={(e) => take(e.target.files?.[0], 'picker')}
        className="peer sr-only"
      />
      {file ? (
        <div className="space-y-5">
          <p className="flex min-w-0 items-center gap-3 text-base font-semibold text-ink">
            <FileText aria-hidden className="size-6 shrink-0 text-brand" />
            <span className="min-w-0 truncate">{file.name}</span>
            {!pending && (
              <label htmlFor="hireability-file" className="shrink-0 cursor-pointer text-sm font-medium text-brand underline underline-offset-4">
                Change
              </label>
            )}
          </p>
          <div className="flex items-start gap-3">
            <Checkbox id="includeInResumeBook" name="includeInResumeBook" value="on" defaultChecked={resumeBookOptIn} className="mt-0.5" />
            <Label htmlFor="includeInResumeBook" className="items-start text-sm leading-relaxed font-normal text-ink">
              Let recruiters and hiring managers find my résumé in the Résumé Book. I can change this any time in Privacy Settings.
            </Label>
          </div>
          <Button type="submit" disabled={pending} className="h-auto min-h-14 w-full rounded-full bg-action px-8 text-base font-semibold text-action-foreground hover:bg-action hover:brightness-95 sm:w-auto">
            {pending ? 'Uploading…' : 'Get my score'}
          </Button>
        </div>
      ) : (
        <label
          htmlFor="hireability-file"
          className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-action px-6 whitespace-nowrap text-base font-semibold text-action-foreground hover:brightness-95 sm:w-auto"
        >
          <Upload aria-hidden className="size-5" /> Choose your résumé
        </label>
      )}
      {!file && (
        <p id="hireability-file-help" className="mt-3 text-sm text-muted-foreground">
          <span className="hidden sm:inline">Or drop it here. </span>PDF or Word (.docx), up to 4 MB.
        </p>
      )}
      <div aria-live="polite">{error && <p className="mt-3 text-base text-destructive">{error}</p>}</div>
      <SpinnerCursor active={pending} />
    </form>
  )
}
