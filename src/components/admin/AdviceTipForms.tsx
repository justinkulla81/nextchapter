'use client'

import { useActionState } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import { checkAdviceInboxNow, updateAdviceTip } from '@/app/support/admin/(portal)/digest/actions'

const INPUT = 'mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-brand'

export function CheckAdviceInboxForm() {
  const [state, formAction] = useActionState(checkAdviceInboxNow, undefined)
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <SubmitButton variant="outline" pendingLabel="Reading…" savedLabel="Done">Check advice@ now</SubmitButton>
      {state?.message && <p role="status" className="text-sm text-primary">{state.message}</p>}
    </form>
  )
}

export function AdviceTipEditForm({ id, headline, tip }: { id: string; headline: string; tip: string }) {
  const [state, formAction] = useActionState(updateAdviceTip, undefined)
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm text-muted-foreground underline underline-offset-4">Edit the tip</summary>
      <form action={formAction} className="mt-2 space-y-2">
        <input type="hidden" name="id" value={id} />
        <label className="block text-sm" htmlFor={`advice-headline-${id}`}>
          Headline
          <input id={`advice-headline-${id}`} name="headline" defaultValue={headline} maxLength={200} className={INPUT} />
        </label>
        <label className="block text-sm" htmlFor={`advice-tip-${id}`}>
          Tip
          <textarea id={`advice-tip-${id}`} name="tip" defaultValue={tip} rows={3} maxLength={1500} className={INPUT} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton size="sm" pendingLabel="Saving…" savedLabel="Saved">Save and approve</SubmitButton>
          {state?.message && <p role="status" className="text-sm text-primary">{state.message}</p>}
        </div>
      </form>
    </details>
  )
}
