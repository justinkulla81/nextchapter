import { HireabilityUpload } from '@/components/onboarding/HireabilityUpload'
import { ScoreSampleCard } from '@/components/marketing/refresh/ScoreSampleCard'

/** The hireability page before a résumé: what you get, the upload, a sample of the score. `data-wide` widens the onboarding frame. */
export function HireabilityStart({ resumeBookOptIn, initialError }: { resumeBookOptIn: boolean; initialError?: string }) {
  return (
    <div data-wide className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-14 [&>*]:min-w-0">
      <div>
        <h1 className="font-display text-4xl leading-[1.1] font-semibold tracking-tight text-balance text-ink sm:text-5xl">See how employers read your résumé</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Your hireability score is a grade, the reason for it and what to fix first. It’s free, with no questions to answer up front.</p>
        <div className="mt-7">
          <HireabilityUpload resumeBookOptIn={resumeBookOptIn} initialError={initialError} />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          <span className="font-semibold text-ink">What happens next:</span> we read your résumé, which takes about a minute, then email you a link to your free account. Your score is the first thing you see there.
        </p>
      </div>
      <ScoreSampleCard />
    </div>
  )
}
