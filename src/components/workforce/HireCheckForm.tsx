'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { submitHireCheck } from '@/app/i/[slug]/hire-check/actions'

const FIELD = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm'

// Yes or No as adjacent buttons; a Yes asks for the job (required), the person (optional, from the people introduced to the employer)
// and the start month (optional). One primary action: "Send my answer".
export function HireCheckForm(p: { slug: string; token: string; initial: 'yes' | 'no' | null; jobs: { id: string; title: string }[]; people: { memberId: string; name: string }[] }) {
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(p.initial)
  const [postingId, setPostingId] = useState('')
  const [memberId, setMemberId] = useState('')
  const [startMonth, setStartMonth] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, start] = useTransition()

  const send = () => {
    if (!answer) return
    setError(null)
    start(async () => {
      try {
        const r = await submitHireCheck(p.slug, p.token, { answer, postingId: answer === 'yes' ? postingId : null, memberId: answer === 'yes' ? memberId : null, startMonth: answer === 'yes' ? startMonth : null })
        if (r.ok) setDone(true)
        else setError(r.error)
      } catch {
        setError('We couldn’t save that. Check your connection and try again.')
      }
    })
  }

  if (done) {
    return (
      <div role="status" className="space-y-2 rounded-lg border border-border p-4">
        <p className="font-medium">Thank you. Your answer is recorded.</p>
        {answer === 'yes' && (
          <Button type="button" variant="outline" onClick={() => { setDone(false); setPostingId(''); setMemberId(''); setStartMonth('') }}>
            Tell us about another hire
          </Button>
        )}
      </div>
    )
  }

  const needJob = answer === 'yes' && !postingId
  return (
    <div className={cn('space-y-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Did you hire anyone through the board?">
        {(['yes', 'no'] as const).map((k) => (
          <Button key={k} type="button" role="radio" aria-checked={answer === k} variant={answer === k ? 'default' : 'outline'} onClick={() => setAnswer(k)}>
            {k === 'yes' ? 'Yes' : 'No'}
          </Button>
        ))}
      </div>
      {answer === 'yes' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="hc-job">Which job?</Label>
            {p.jobs.length ? (
              <select id="hc-job" className={FIELD} value={postingId} onChange={(e) => setPostingId(e.target.value)}>
                <option value="">Pick the job</option>
                {p.jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
              </select>
            ) : (
              <p className="text-sm text-muted-foreground">We don&apos;t see any of your jobs on the board in the last four months. Reply to the email and tell us about the hire.</p>
            )}
          </div>
          {p.people.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="hc-person">Who? (optional)</Label>
              <select id="hc-person" className={FIELD} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                <option value="">Someone else, or I&apos;d rather not say</option>
                {p.people.map((m) => <option key={m.memberId} value={m.memberId}>{m.name}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">The people you were introduced to through the board.</p>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="hc-month">Start month (optional)</Label>
            <input id="hc-month" type="month" className={FIELD} value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" size="lg" onClick={send} disabled={pending || !answer || needJob} aria-busy={pending} className={cn(pending && 'cursor-wait')}>
        {pending ? 'Sending…' : 'Send my answer'}
      </Button>
      {!answer && <p className="text-xs text-muted-foreground">Pick Yes or No to send.</p>}
      {needJob && p.jobs.length > 0 && <p className="text-xs text-muted-foreground">Pick the job you filled to send.</p>}
    </div>
  )
}
