'use client'

import { useActionState } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import { rebuildPlaybook } from '@/app/support/admin/(portal)/stories/actions'

export function RebuildPlaybookForm({ first }: { first: boolean }) {
  const [state, formAction] = useActionState(rebuildPlaybook, undefined)
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <SubmitButton pendingLabel="Reading the stories…" savedLabel="Done">{first ? 'Find themes and advice' : 'Update themes and advice'}</SubmitButton>
      {state?.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  )
}
