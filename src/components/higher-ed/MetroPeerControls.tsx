'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmActionButton } from '@/components/higher-ed/ConfirmActionButton'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { addMetroPeer, removeMetroPeer, resetMetroPeers } from '@/app/i/[slug]/(portal)/peer-compare-actions'
import { cn } from '@/lib/utils'

type Result = { error?: string; message?: string } | undefined

/** Add a metro to the comparison: a search box over all 387 metros (five or more options: a searchable list). */
export function AddMetroPeerForm({ slug, names }: { slug: string; names: string[] }) {
  const [state, action, pending] = useActionState<Result, FormData>(addMetroPeer.bind(null, slug), undefined)
  return (
    <form action={action} className={cn('flex flex-wrap items-end gap-2', pending && 'cursor-wait')}>
      <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
        <span className="font-medium">Add a metro to compare</span>
        <input name="metro" list="peer-metros" autoComplete="off" required placeholder="Start typing a city or metro name" className="rounded-md border border-border bg-background px-3 py-2 text-sm" />
      </label>
      <datalist id="peer-metros">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? 'Adding…' : 'Add metro'}</Button>
      {state?.error && <p role="alert" className="w-full text-sm text-destructive">{state.error}</p>}
      {state?.message && <p role="status" className="w-full text-sm text-muted-foreground">{state.message}</p>}
    </form>
  )
}

export function RemoveMetroPeerButton({ slug, cbsa, name }: { slug: string; cbsa: string; name: string }) {
  return <ConfirmActionButton label="Remove" confirm={`Stop comparing with ${name}?`} confirmLabel="Remove" variant="outline" run={() => removeMetroPeer(slug, cbsa)} />
}

export function ResetMetroPeersButton({ slug }: { slug: string }) {
  return <ConfirmActionButton label="Use suggested peers" confirm="Replace your chosen metros with the suggested peers? You can choose again at any time." confirmLabel="Use suggested peers" variant="outline" run={() => resetMetroPeers(slug)} />
}

/** A source or example link that records which one was opened. */
export function PeerLink({ href, event, properties, children }: { href: string; event: string; properties: Record<string, unknown>; children: React.ReactNode }) {
  return (
    <TrackedLink href={href} event={event} properties={properties} className="font-medium text-primary underline-offset-2 hover:underline">
      {children}
    </TrackedLink>
  )
}
