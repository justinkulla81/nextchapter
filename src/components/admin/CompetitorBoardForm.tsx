'use client'

import { useActionState, useState } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import { addBoardAction, type AddBoardState } from '@/app/support/admin/(portal)/vision/competitors/boards/actions'
import { BOARD_PLATFORMS, PLATFORM_LABEL, type BoardPlatform } from '@/lib/vision/competitor-boards-core'

/** Adds a competitor's job board and reads it at once. Keeps what was typed when the board cannot be added. */
export function CompetitorBoardForm() {
  const [state, action] = useActionState<AddBoardState, FormData>(addBoardAction, {})
  const v = state.values
  const [platform, setPlatform] = useState<BoardPlatform>((v?.platform as BoardPlatform) || 'GETRO')

  return (
    <form action={action} className="space-y-4" key={state.message ?? 'form'}>
      <fieldset>
        <legend className="text-sm font-medium">Software the board runs on</legend>
        <input type="hidden" name="platform" value={platform} />
        <div className="mt-2 inline-flex rounded-md border" role="radiogroup" aria-label="Software the board runs on">
          {BOARD_PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={platform === p}
              onClick={() => setPlatform(p)}
              className={`px-4 py-2 text-sm first:rounded-l-md last:rounded-r-md ${platform === p ? 'bg-foreground text-background' : 'hover:bg-muted'}`}
            >
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="font-medium">Board address</span>
          <input name="url" required defaultValue={v?.url} placeholder="https://jobs.example.org" className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Organization that runs it</span>
          <input name="organization" required defaultValue={v?.organization} placeholder="Flint & Genesee Group" className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="font-medium">States it covers</span>
          <input name="states" required defaultValue={v?.states} placeholder="MI" className="mt-1 w-full rounded-md border bg-background px-3 py-2" />
          <span className="mt-1 block text-xs text-muted-foreground">Two-letter codes. Its employers&apos; jobs are read only in these states.</span>
        </label>
      </div>
      <SubmitButton pendingLabel="Adding and reading the board…">Add board and read it</SubmitButton>
      {state.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{state.message}</p>}
    </form>
  )
}
