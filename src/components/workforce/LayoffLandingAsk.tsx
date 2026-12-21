// The one registration ask on an industry layoff landing page (/hiring/<org>/<industry>-in-<city>-<st>), in place of the generic
// next-step box: the same navy box and one yellow button, but the link carries "I was laid off", the visitor's place and the
// organization's region into onboarding (src/lib/onboarding/arrived-from.ts), so their plan opens with "Your next step" here.

import { TrackedLink } from '@/components/marketing/TrackedLink'
import { placeStartHref } from '@/lib/onboarding/arrived-from'

export function LayoffLandingAsk({ region, regionName, state, city, slug, industry, institutionId, course }: { region: string | null; regionName: string; state: string; city: string; slug: string; industry: string; institutionId: string; course: boolean }) {
  const href = placeStartHref({ situation: 'just_laid_off', state, area: city, from: `top_hiring_${slug}`.slice(0, 80), region })
  return (
    <section id="get-started" aria-labelledby="landing-ask" className="mt-6 scroll-mt-6 rounded-3xl bg-navy p-4 text-white sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="max-w-2xl">
          <h2 id="landing-ask" className="text-lg font-semibold tracking-tight sm:text-xl">Get your next step in {regionName}</h2>
          <p className="mt-1 text-sm text-white/85">A free plan: the {regionName} jobs closest to your work{course ? ', and a short course if AI is changing your role' : ''}.</p>
        </div>
        <TrackedLink
          href={href}
          event="industry_landing_signup_clicked"
          properties={{ institutionId, slug, industry, city, state, region }}
          gtagEvent="pull_cta_clicked"
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-action px-6 text-base font-semibold text-action-foreground hover:brightness-95 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          Get my next step
        </TrackedLink>
      </div>
    </section>
  )
}
