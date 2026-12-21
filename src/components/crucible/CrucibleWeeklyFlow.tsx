'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePostHog } from '@/lib/posthog/client'
import {
  submitCrucibleWeekly,
  setCrucibleWeeklyOptInFromCookie,
  type CrucibleWeeklyState,
  type CrucibleWeeklyResult,
} from '@/app/noexperience/actions'
import { CrucibleDesignMockup } from '@/components/crucible/CrucibleDesignMockup'
import type { CrucibleDesignMockupId } from '@/lib/crucible/variants'
import type { CrucibleVerdictValue } from '@/lib/crucible/scoring-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

const VERDICTS: { value: CrucibleVerdictValue; label: string }[] = [
  { value: 'SHIP', label: 'Ship' },
  { value: 'BLOCK', label: 'Block' },
  { value: 'SHIP_WITH_CONDITIONS', label: 'Ship with conditions' },
]

export function CrucibleWeeklyFlow({ state }: { state: CrucibleWeeklyState }) {
  const posthog = usePostHog()
  const [isPending, startTransition] = useTransition()
  const [picked, setPicked] = useState<Set<string>>(new Set(state.answered?.picked ?? []))
  const [verdict, setVerdict] = useState<CrucibleVerdictValue | null>(state.answered?.verdict ?? null)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<CrucibleWeeklyResult | null>(state.answered)
  const [optedIn, setOptedIn] = useState(state.optedIn)
  const [error, setError] = useState<string | null>(null)
  const s = state.scenario

  useEffect(() => {
    posthog?.capture('crucible_weekly_viewed', { weekKey: state.weekKey, scenarioId: s.id, answered: !!state.answered })
  }, [posthog, state.weekKey, s.id, state.answered])

  function submit() {
    if (!verdict) {
      setError('Pick a verdict before submitting.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const res = await submitCrucibleWeekly({ selectedOptionIds: Array.from(picked), verdict, reason: reason.trim() || undefined })
        setResult(res)
        posthog?.capture('crucible_weekly_answered', { weekKey: state.weekKey, scenarioId: s.id, caughtDefect: res.caughtDefect, passed: res.passed })
      } catch {
        setError("We couldn't save your answer. Try again.")
      }
    })
  }

  function toggleOptIn(next: boolean) {
    startTransition(async () => {
      try {
        await setCrucibleWeeklyOptInFromCookie(next)
        setOptedIn(next)
        posthog?.capture(next ? 'crucible_weekly_opted_in' : 'crucible_weekly_opted_out', { from: 'weekly' })
      } catch {
        setError("We couldn't save that. Try again.")
      }
    })
  }

  return (
    <div className={cn('mx-auto w-full max-w-3xl space-y-6 px-6 py-10', isPending && 'cursor-wait [&_*]:cursor-wait')}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">This week&apos;s challenge · about 3 minutes</p>
        <h1 className="mt-2 text-xl font-semibold text-foreground">{s.scenarioTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{s.brief}</p>
      </div>

      {s.visualMockup ? (
        <div className="rounded-lg border border-border bg-muted/30 p-6">
          <CrucibleDesignMockup id={s.visualMockup as CrucibleDesignMockupId} />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-[#0D0A14] font-mono text-sm">
          {s.lines.map((line) => (
            <div key={line.line} className="flex items-start gap-3 px-3 py-1">
              <span className="w-6 shrink-0 text-right text-white/30">{line.line}</span>
              <span className="flex-1 whitespace-pre text-white/90">{line.text || ' '}</span>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{s.checklistPrompt}</p>
        <div className="space-y-2 rounded-lg border border-border bg-white p-3">
          {s.options.map((opt) => {
            const isDefect = result?.defectOptionId === opt.id
            const isHerring = result?.herringOptionId === opt.id
            return (
              <label
                key={opt.id}
                className={cn(
                  'flex items-start gap-2 rounded-md p-1 text-sm text-foreground',
                  result ? 'cursor-default' : 'cursor-pointer',
                  isDefect && 'bg-brand/10',
                  isHerring && 'bg-orange/10'
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  disabled={!!result}
                  checked={picked.has(opt.id)}
                  onChange={() =>
                    setPicked((prev) => {
                      const next = new Set(prev)
                      if (next.has(opt.id)) next.delete(opt.id)
                      else next.add(opt.id)
                      return next
                    })
                  }
                />
                <span>
                  {opt.label}
                  {isDefect && <span className="block text-xs font-semibold text-foreground/70">The real problem</span>}
                  {isHerring && <span className="block text-xs font-semibold text-foreground/70">Minor, not worth blocking</span>}
                </span>
              </label>
            )
          })}
        </div>
      </div>

      {!result ? (
        <>
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Your verdict</p>
            <div className="flex flex-wrap gap-2">
              {VERDICTS.map((v) => (
                <button
                  key={v.value}
                  type="button"
                  onClick={() => setVerdict(v.value)}
                  className={cn('rounded-full border-2 px-4 py-2 text-sm font-semibold', verdict === v.value ? 'border-brand bg-brand text-white' : 'border-border text-foreground')}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="weekly-reason">In one line, why? (optional)</Label>
            <Input id="weekly-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </div>
          {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <Button size="lg" className="w-full" disabled={isPending} onClick={submit}>
            Submit my verdict
          </Button>
          {!verdict && <p className="text-center text-xs text-muted-foreground">Pick a verdict above to submit.</p>}
        </>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-white p-4 text-center">
            <p className="text-lg font-semibold text-foreground">{result.passed ? 'You caught it.' : result.caughtDefect ? 'You spotted it, but your verdict let it through.' : 'This one got past you.'}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {result.caughtShare}% of {result.answers} {result.answers === 1 ? 'answer' : 'answers'} this week caught it. You&apos;ve answered{' '}
              {result.streak} weekly {result.streak === 1 ? 'challenge' : 'challenges'}.
            </p>
          </div>
          <div className="space-y-3 rounded-lg border border-border bg-off-white p-4 text-sm">
            <p>
              <span className="font-semibold text-foreground">Why it breaks: </span>
              <span className="text-muted-foreground">{result.fixExplanation}</span>
            </p>
            <p>
              <span className="font-semibold text-foreground">Why the distraction isn&apos;t a blocker: </span>
              <span className="text-muted-foreground">{result.herringExplanation}</span>
            </p>
          </div>
          <p className="text-center text-sm text-muted-foreground">A new one is here next Monday.</p>
        </div>
      )}

      {state.canOptIn && (
        <label className="flex items-start gap-2 rounded-lg border border-border bg-white p-4 text-sm text-foreground">
          <input type="checkbox" className="mt-0.5" checked={optedIn} disabled={isPending} onChange={(e) => toggleOptIn(e.target.checked)} />
          <span>Email me each new weekly challenge on Monday. Unsubscribe from any email.</span>
        </label>
      )}
      <p className="text-center text-sm">
        <Link href="/noexperience/test" className="text-primary underline underline-offset-4">
          Back to my results
        </Link>
      </p>
    </div>
  )
}
