'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/ui/submit-button'
import { Label } from '@/components/ui/label'
import { openForSupport } from '@/app/support/admin/(portal)/candidates/[id]/hiring-wall-actions'

export function HiringWallGate({ candidateId }: { candidateId: string }) {
  const [state, action] = useActionState(openForSupport, undefined)
  return (
    <div className="mx-auto max-w-xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">This person applied to work at NextChapter</h1>
        <p className="mt-2 text-muted-foreground">
          Their scores, notes and job search are not part of their application. To decide on hiring, use what they sent on the{' '}
          <Link href="/support/admin/career-applications" className="underline underline-offset-4">applications page</Link>.
        </p>
      </div>
      <form action={action} className="space-y-3">
        <input type="hidden" name="candidateId" value={candidateId} />
        <Label htmlFor="reason">Helping them with their account? Say what they need. It is logged.</Label>
        <input id="reason" name="reason" required maxLength={500} className="w-full rounded-lg border border-input bg-white px-3 py-2 text-sm" />
        {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}
        <SubmitButton variant="outline" pendingLabel="Opening…">Open for support, 1 hour</SubmitButton>
      </form>
    </div>
  )
}
