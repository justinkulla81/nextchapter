'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { reportEmployedFromEmail, type EmployedFromEmailResult } from './actions'
import { cn } from '@/lib/utils'

export function EmployedForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<EmployedFromEmailResult, FormData>(reportEmployedFromEmail.bind(null, token), undefined)
  if (state?.ok) return <p role="status" className="text-lg font-semibold">Congratulations, and thanks for telling us.</p>
  return (
    <form action={action} className={cn('space-y-3', pending && 'cursor-wait')}>
      <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Yes, I got a job'}</Button>
      {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
