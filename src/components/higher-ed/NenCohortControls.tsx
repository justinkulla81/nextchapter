'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { ConfirmActionButton } from '@/components/higher-ed/ConfirmActionButton'
import { createNenCohort, setNenCohortOpen, type NenCohortResult } from '@/app/i/[slug]/(portal)/nen-cohort-actions'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

/** Add an invite group: a name, and the code is made for you. */
export function CreateNenCohortForm({ slug, workspace }: { slug: string; workspace: string }) {
  const [state, action, pending] = useActionState<NenCohortResult, FormData>(createNenCohort.bind(null, slug, workspace), undefined)
  return (
    <form action={action} className={cn('flex flex-wrap items-end gap-2', pending && 'cursor-wait')}>
      <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
        <span className="font-medium">Group name</span>
        <input name="name" required minLength={2} maxLength={80} placeholder="Spring 2027 cohort" className="rounded-md border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <Button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add group'}</Button>
      {state?.error && <p role="alert" className="w-full text-sm text-destructive">{state.error}</p>}
      {state?.message && <p role="status" className="w-full text-sm text-muted-foreground">{state.message}</p>}
    </form>
  )
}

export function CopyInviteLink({ url, cohortId }: { url: string; cohortId: string }) {
  return <CopyButton text={url} label="Copy invite link" onCopy={() => posthog.capture('nen_invite_link_copied', { cohortId })} />
}

export function NenCohortOpenButton({ slug, workspace, id, name, open }: { slug: string; workspace: string; id: string; name: string; open: boolean }) {
  return open ? (
    <ConfirmActionButton
      label="Close group"
      confirm={`Close “${name}”? Its invite link stops adding people. Results stay.`}
      confirmLabel="Close group"
      variant="outline"
      run={() => setNenCohortOpen(slug, workspace, id, false)}
    />
  ) : (
    <ConfirmActionButton label="Reopen group" confirm={`Reopen “${name}”? Its invite link works again.`} confirmLabel="Reopen group" variant="outline" run={() => setNenCohortOpen(slug, workspace, id, true)} />
  )
}
