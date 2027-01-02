'use client'

import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { coachLink } from './CoachCard'

/** 75 → "1 hour 15 minutes"; the target, a round number, reads as "5 hours". */
export function timeWords(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  const parts = [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m || !h ? `${m} minute${m === 1 ? '' : 's'}` : ''].filter(Boolean)
  return parts.join(' ')
}

export function EffortCard({ minutes, streak, noticed }: { minutes: { done: number; target: number } | null; streak: number; noticed: { label: string; text: string }[] }) {
  const share = minutes ? Math.min(100, Math.round((minutes.done / minutes.target) * 100)) : 0
  return (
    <section aria-labelledby="effort" className="space-y-3 rounded-2xl border border-border bg-white p-5 sm:p-7">
      <h2 id="effort" className="font-display text-xl font-semibold text-ink">Your effort this week</h2>
      {minutes && (
        <>
          <p className="text-base text-ink">
            {timeWords(minutes.done)} of {timeWords(minutes.target)}
            {minutes.done >= minutes.target ? ' · goal reached' : ''}
            {streak >= 2 ? ` · active ${streak} days in a row` : ''}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-border" role="meter" aria-label="Search time this week, in minutes" aria-valuemin={0} aria-valuemax={minutes.target} aria-valuenow={Math.min(minutes.done, minutes.target)}>
            <div className="h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
          </div>
        </>
      )}
      {noticed.length > 0 && (
        <details onToggle={(e) => posthog.capture('coach_noticed_toggled', { open: e.currentTarget.open, lines: noticed.length })}>
          <summary className={cn(coachLink, 'inline-block cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>Show what we noticed</summary>
          <ul className="mt-3 space-y-3 text-base text-ink">
            {noticed.map((n) => <li key={n.label}><span className="font-semibold">{n.label}:</span> {n.text}</li>)}
          </ul>
        </details>
      )}
    </section>
  )
}
