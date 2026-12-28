'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { usePostHog } from '@/lib/posthog/client'
import {
  publishCrucibleProof,
  unpublishCrucibleProof,
  setCrucibleWeeklyOptIn,
  type CrucibleResultSummary,
} from '@/app/noexperience/actions'
import { CrucibleSkillProfile } from '@/components/crucible/CrucibleSkillProfile'
import { BADGE_MIN_SCORE, linkedInAddUrl, proofUrl } from '@/lib/crucible/proof'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'

// The results screen's Phase 1 parts: the skill profile, the opt-in public
// proof page (with the LinkedIn badge for a pass), and the weekly challenge
// opt-in. Each change is a separate, reversible choice.
export function CrucibleResultExtras({ sessionId, result, hasEmail }: { sessionId: string; result: CrucibleResultSummary; hasEmail: boolean }) {
  const posthog = usePostHog()
  const [isPending, startTransition] = useTransition()
  const [slug, setSlug] = useState(result.proofSlug)
  const [published, setPublished] = useState(result.proofPublished)
  const [publishedAt, setPublishedAt] = useState(result.proofPublishedAt)
  const [weekly, setWeekly] = useState(result.weeklyOptIn)
  const [error, setError] = useState<string | null>(null)
  const earnedBadge = result.score >= BADGE_MIN_SCORE

  function publish() {
    setError(null)
    startTransition(async () => {
      try {
        const res = await publishCrucibleProof(sessionId)
        setSlug(res.slug)
        setPublished(true)
        setPublishedAt(res.publishedAt)
        posthog?.capture('crucible_proof_published', { sessionId, score: result.score, branch: result.branch })
      } catch {
        setError("We couldn't create your page. Try again.")
      }
    })
  }

  function unpublish() {
    setError(null)
    startTransition(async () => {
      try {
        await unpublishCrucibleProof(sessionId)
        setPublished(false)
        posthog?.capture('crucible_proof_unpublished', { sessionId })
      } catch {
        setError("We couldn't take your page down. Try again.")
      }
    })
  }

  function toggleWeekly(next: boolean) {
    setError(null)
    startTransition(async () => {
      try {
        await setCrucibleWeeklyOptIn(sessionId, next)
        setWeekly(next)
        posthog?.capture(next ? 'crucible_weekly_opted_in' : 'crucible_weekly_opted_out', { sessionId, from: 'results' })
      } catch {
        setError("We couldn't save that. Try again.")
      }
    })
  }

  const url = slug ? proofUrl(slug) : null

  return (
    <div className={cn('space-y-6', isPending && 'cursor-wait [&_*]:cursor-wait')}>
      <div className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Your skill profile</p>
          <p className="text-xs text-muted-foreground">Each skill shows what it&apos;s based on. None of these change your score.</p>
        </div>
        <CrucibleSkillProfile skills={result.skills} />
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-white p-4">
        <p className="text-sm font-semibold text-foreground">Your proof page</p>
        {published && url ? (
          <>
            <p className="text-sm text-muted-foreground">
              Your page is public. Anyone with the link sees your score, skill profile and your calls, not your email or
              résumé.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={url} className="break-all text-sm font-medium text-primary underline underline-offset-4">
                {url}
              </Link>
              <CopyButton text={url} label="Copy your proof page link" onCopy={() => posthog?.capture('crucible_proof_link_copied', { sessionId })} />
            </div>
            {earnedBadge && publishedAt && (
              <a
                href={linkedInAddUrl({ variant: result.variant, slug: slug!, issuedAt: new Date(publishedAt) })}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => posthog?.capture('crucible_badge_linkedin_clicked', { sessionId, score: result.score })}
                className="inline-flex rounded-full bg-[#0A66C2] px-4 py-2 text-sm font-semibold text-white"
              >
                Add the badge to LinkedIn
              </a>
            )}
            <button type="button" disabled={isPending} onClick={unpublish} className="block text-xs text-muted-foreground underline underline-offset-4">
              Take my page down
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              A public page with your score, skill profile and calls, to link from LinkedIn or a job application.
              {earnedBadge
                ? ' Your score earns the verified badge, which anyone can check.'
                : ` The verified badge comes with a score of ${BADGE_MIN_SCORE} or more.`}{' '}
              You can take it down any time.
            </p>
            <Button variant="outline" disabled={isPending} onClick={publish}>
              Create my proof page
            </Button>
          </>
        )}
      </div>

      {hasEmail && (
        <label className="flex items-start gap-2 rounded-lg border border-border bg-white p-4 text-sm text-foreground">
          <input type="checkbox" className="mt-0.5" checked={weekly} disabled={isPending} onChange={(e) => toggleWeekly(e.target.checked)} />
          <span>
            Email me the weekly challenge: one new AI mistake to catch every Monday, about 3 minutes. Each one adds to
            your work-ethic evidence. Unsubscribe from any email.
          </span>
        </label>
      )}

      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    </div>
  )
}
