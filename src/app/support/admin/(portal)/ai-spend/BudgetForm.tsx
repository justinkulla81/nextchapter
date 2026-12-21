'use client'

import { useActionState } from 'react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import { setOrgAiBudget, type BudgetFormState } from './actions'

export function BudgetForm({ defaultOrg = '', defaultUsd }: { defaultOrg?: string; defaultUsd?: number }) {
  const [state, action, pending] = useActionState<BudgetFormState, FormData>(setOrgAiBudget, undefined)
  return (
    <form action={action} onSubmit={() => posthog.capture('ai_org_budget_submitted', { org: defaultOrg || null })} className="flex flex-wrap items-end gap-2" style={pending ? { cursor: 'wait' } : undefined}>
      <label className="text-sm">
        <span className="block text-muted-foreground">Organization slug</span>
        <input name="org" defaultValue={defaultOrg} required className="h-9 w-48 rounded-md border border-input bg-background px-2" />
      </label>
      <label className="text-sm">
        <span className="block text-muted-foreground">Included monthly budget, $</span>
        <input name="monthlyUsd" type="number" min={0} max={100000} step={1} defaultValue={defaultUsd} required className="h-9 w-32 rounded-md border border-input bg-background px-2" />
      </label>
      <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save budget'}</Button>
      {state?.ok && <p role="status" className="w-full text-sm text-emerald-700">{state.ok}</p>}
      {state?.error && <p role="alert" className="w-full text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
