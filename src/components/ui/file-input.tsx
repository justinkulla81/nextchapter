'use client'

import * as React from 'react'
import { Input } from '@/components/ui/input'
import { posthog } from '@/lib/posthog/client'
import { fileProblem, type UploadFileKind } from '@/lib/uploads/browser-limit'

type Props = Omit<React.ComponentProps<'input'>, 'type' | 'onChange' | 'value' | 'multiple'> & {
  /** What is being chosen, for the wording of a refusal. */
  kind?: UploadFileKind
  /** The extensions the server accepts. Leave out to let the server judge the type. A résumé is always PDF or Word. */
  exts?: readonly string[]
  /** The server's own limit, when it is below the 4 MB a browser can send. */
  maxBytes?: number
  /** The file that was taken, or null when none was (cleared, or refused). */
  onFile?: (file: File | null, input: HTMLInputElement) => void
  /** Give this to show the refusal yourself (an input hidden inside a label); otherwise it shows under the input. */
  onProblem?: (message: string | null) => void
  /** A bare input with only `className`, not the bordered field. */
  bare?: boolean
}

/** Bytes of the other files already chosen in the same form: they all travel in one request. */
function otherFileBytes(input: HTMLInputElement): number {
  let total = 0
  for (const el of Array.from(input.form?.elements ?? [])) {
    if (el instanceof HTMLInputElement && el.type === 'file' && el !== input) for (const f of Array.from(el.files ?? [])) total += f.size
  }
  return total
}

/**
 * A file input that turns away, as soon as it is chosen, a file the form could not send or the server would not take, and says why.
 * The refused file is cleared and nothing is submitted, so everything else typed in the form stays.
 */
export function FileInput({ kind = 'file', exts, maxBytes, onFile, onProblem, bare = false, ...props }: Props) {
  const [problem, setProblem] = React.useState<string | null>(null)
  const problemId = React.useId()

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const file = input.files?.[0] ?? null
    const why = file ? fileProblem(file, { kind, exts, maxBytes, otherBytes: otherFileBytes(input) }) : null
    if (file && why) {
      input.value = ''
      posthog.capture('upload_file_refused', { field: props.name ?? props.id ?? null, page: window.location.pathname, kind, reason: why.reason, sizeKb: Math.round(file.size / 1024), fileType: file.name.split('.').pop()?.toLowerCase() ?? '' })
    }
    setProblem(why?.message ?? null)
    onProblem?.(why?.message ?? null)
    onFile?.(why ? null : file, input)
  }

  const shown = onProblem ? null : problem
  const shared = { ...props, type: 'file' as const, onChange, 'aria-invalid': problem ? true : props['aria-invalid'], 'aria-describedby': [props['aria-describedby'], shown && problemId].filter(Boolean).join(' ') || undefined }
  return (
    <>
      {bare ? <input {...shared} /> : <Input {...shared} />}
      {shown && (
        <span id={problemId} role="alert" className="mt-1 block text-sm font-normal text-destructive">
          {shown}
        </span>
      )}
    </>
  )
}
