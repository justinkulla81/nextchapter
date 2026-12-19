'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'
import { Spinner } from '@/components/ui/spinner'
import type { Grade } from '@/lib/scoring/grade'

// The hireability flow's payoff (owner decision 2026-12-19): the first thing a member who joined résumé-first sees on Home,
// in the place of today's note, until they answer the questions that make it more accurate. One headline (the grade and what
// it means), one primary action (what to fix), and the questions as the quiet second step.

export const HIREABILITY_LINES: Record<Grade, string> = {
  A: 'Employers are likely to call you back for roles like yours.',
  B: 'Most employers will read you as a fit. A few fixes would get you more callbacks.',
  C: 'Some employers will pass on your résumé as it reads today.',
  D: 'Most employers will pass on your résumé as it reads today. The fixes are clear.',
  F: 'As your résumé reads today, employers are unlikely to call back. Start with the fixes.',
}

const PENDING_REFRESH_MS = 6000
const PENDING_MAX_REFRESHES = 20

export function HireabilityScoreNote({ grade, questionsHref, fixHref }: { grade: Grade | null; questionsHref: string; fixHref: string }) {
  const router = useRouter()

  useEffect(() => {
    if (grade) {
      posthog.capture('hireability_score_shown', { grade })
      return
    }
    // The score is still being worked out (about a minute after the résumé is read): look again every few seconds.
    let n = 0
    const timer = setInterval(() => {
      n += 1
      if (n > PENDING_MAX_REFRESHES) clearInterval(timer)
      else router.refresh()
    }, PENDING_REFRESH_MS)
    return () => clearInterval(timer)
  }, [grade, router])

  return (
    <section aria-labelledby="hireability" className="space-y-4 rounded-2xl border border-paper-edge bg-paper p-5 sm:p-7">
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Your hireability score</p>
      {grade ? (
        <div className="flex items-start gap-4">
          <span aria-hidden className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-ink font-display text-4xl font-semibold text-ink">
            {grade}
          </span>
          <h2 id="hireability" className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-3xl">
            <span className="sr-only">Grade {grade}. </span>
            {HIREABILITY_LINES[grade]}
          </h2>
        </div>
      ) : (
        <div className="flex cursor-progress items-center gap-3" role="status" aria-live="polite">
          <Spinner size={28} />
          <h2 id="hireability" className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink">
            We’re working out your score. It appears here in about a minute.
          </h2>
        </div>
      )}
      <p className="max-w-2xl text-base text-ink">
        <span className="font-semibold">Why:</span> it’s how an employer screening for roles like yours reads your résumé: your
        experience against what those roles ask for, and how clearly the résumé shows it.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {grade && (
          <Link
            href={fixHref}
            onClick={() => posthog.capture('hireability_fix_clicked', { grade })}
            className="inline-flex h-12 items-center rounded-full bg-action px-8 text-base font-semibold text-action-foreground hover:brightness-95"
          >
            See what to fix
          </Link>
        )}
        <Link
          href={questionsHref}
          onClick={() => posthog.capture('hireability_questions_clicked', { grade })}
          className="text-base font-medium text-brand underline underline-offset-4"
        >
          Make it more accurate: answer a few questions
        </Link>
      </div>
    </section>
  )
}
