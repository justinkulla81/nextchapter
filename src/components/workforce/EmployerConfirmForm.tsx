'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { submitEmployerAnswer } from '@/app/i/[slug]/move/[id]/actions'
import { EMPLOYER_ANSWERS } from '@/lib/workforce/move-verification'

export function EmployerConfirmForm(p: { slug: string; id: string; sig: string; initial: string | null; preview?: boolean }) {
  const [answer, setAnswer] = useState(p.initial)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [pending, start] = useTransition()
  const send = () => {
    if (!answer) return
    setError(null)
    if (p.preview) return setDone(true)
    start(async () => {
      const r = await submitEmployerAnswer(p.slug, p.id, p.sig, answer)
      if (r.ok) setDone(true)
      else setError(r.error)
    })
  }
  if (done) {
    return (
      <div role="status" className="space-y-2 rounded-lg border border-border p-4">
        <p className="font-medium">Thank you. Your answer is recorded.</p>
        <Button type="button" variant="outline" onClick={() => setDone(false)}>Change my answer</Button>
      </div>
    )
  }
  return (
    <div className={cn('space-y-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Did they start?">
        {EMPLOYER_ANSWERS.map((o) => (
          <Button key={o.key} type="button" role="radio" aria-checked={answer === o.key} variant={answer === o.key ? 'default' : 'outline'} onClick={() => setAnswer(o.key)}>
            {o.label}
          </Button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" size="lg" onClick={send} disabled={pending || !answer} aria-busy={pending} className={cn(pending && 'cursor-wait')}>
        {pending ? 'Sending…' : 'Send my answer'}
      </Button>
      {!answer && <p className="text-xs text-muted-foreground">Pick an answer to send.</p>}
    </div>
  )
}
