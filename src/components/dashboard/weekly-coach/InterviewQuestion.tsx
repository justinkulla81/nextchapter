'use client'

import { useState, useTransition } from 'react'
import { answerUpcomingEvent } from '@/app/dashboard/coach-actions'
import { cn } from '@/lib/utils'
import { coachLink } from './CoachCard'

/** "Is this a job interview?" A calendar title is only a guess, so the member says. */
export function InterviewQuestion({ eventId, fact }: { eventId: string; fact: string }) {
  const [answer, setAnswer] = useState<'interview' | 'no' | null>(null)
  const [failed, setFailed] = useState(false)
  const [pending, start] = useTransition()
  const say = (a: 'interview' | 'no' | null) =>
    start(async () => {
      const r = await answerUpcomingEvent(eventId, a).catch(() => ({ ok: false }))
      setFailed(!r.ok)
      if (r.ok) setAnswer(a)
    })
  return (
    <div className={cn('space-y-3', pending && 'cursor-wait')}>
      <p className="text-base text-ink"><span className="font-semibold">Is this a job interview?</span> {fact}</p>
      {answer ? (
        <p role="status" className="text-sm text-ink">
          {answer === 'interview' ? 'Got it. Preparing for it is on your list.' : 'Thanks. We’ll leave it out of your plan.'}{' '}
          <button type="button" disabled={pending} className={coachLink} onClick={() => say(null)}>Change</button>
        </p>
      ) : (
        <div className="flex gap-2">
          {([['interview', 'Yes, it is'], ['no', 'No, it isn’t']] as const).map(([a, label]) => (
            <button key={a} type="button" disabled={pending} onClick={() => say(a)} className="min-h-11 rounded-full border border-ink bg-white px-6 text-sm font-semibold text-ink hover:bg-muted disabled:cursor-wait">{label}</button>
          ))}
        </div>
      )}
      {failed && <p role="alert" className="text-sm text-destructive">That didn’t save. Try again.</p>}
    </div>
  )
}
