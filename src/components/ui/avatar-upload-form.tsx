'use client'

import { useActionState, useRef, useState } from 'react'
import { AvatarDisplay } from '@/components/ui/avatar-display'
import { SubmitButton } from '@/components/ui/submit-button'
import { FileInput } from '@/components/ui/file-input'

export type AvatarUploadState = { error?: string } | undefined

// Reusable across all 4 portals (candidate, coach, recruiter, employer) —
// each portal's settings page passes its own server actions bound to the
// right profile table.
export function AvatarUploadForm({
  displayName,
  currentUrl,
  uploadAction,
  removeAction,
  points,
}: {
  displayName: string
  currentUrl: string | null
  uploadAction: (prevState: AvatarUploadState, formData: FormData) => Promise<AvatarUploadState>
  removeAction: () => Promise<void>
  // Only the candidate portal earns Weekly Search Sprint points for this —
  // coach/recruiter/employer settings pages simply omit this prop.
  points?: number
}) {
  const [state, formAction, isPending] = useActionState(uploadAction, undefined)
  const formRef = useRef<HTMLFormElement>(null)
  const [problem, setProblem] = useState<string | null>(null)

  return (
    <div className="flex flex-wrap items-center gap-4">
      <AvatarDisplay name={displayName} url={currentUrl} size={56} />

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <form
            ref={formRef}
            action={formAction}
            className={isPending ? 'cursor-wait' : undefined}
            data-bulk-save-skip
          >
            <label className="cursor-pointer text-sm font-medium text-brand underline underline-offset-4">
              {isPending ? 'Uploading…' : currentUrl ? 'Change photo' : 'Upload photo'}
              <FileInput
                bare
                kind="image"
                exts={['png', 'jpg', 'jpeg', 'webp']}
                name="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={isPending}
                onProblem={setProblem}
                onFile={(f) => f && formRef.current?.requestSubmit()}
              />
            </label>
          </form>

          {!currentUrl && points && (
            <span className="text-xs font-medium text-muted-foreground tabular-nums">+{points} pts</span>
          )}

          {currentUrl && (
            <form action={removeAction} data-bulk-save-skip>
              <SubmitButton variant="ghost" size="sm">
                Remove
              </SubmitButton>
            </form>
          )}
        </div>

        {(problem ?? state?.error) && <p role="alert" className="text-sm text-destructive">{problem ?? state?.error}</p>}
      </div>
    </div>
  )
}
