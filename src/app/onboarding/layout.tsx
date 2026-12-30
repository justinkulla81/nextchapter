import type { Metadata } from 'next'
import { getSessionIdentity } from '@/lib/supabase/get-current-user'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { redirectIfNotCandidate } from '@/lib/auth/redirect-non-candidate'
import { OnboardingStepper } from '@/components/onboarding/OnboardingStepper'
import { Logo } from '@/components/Logo'
import { flowOfProfile } from '@/lib/onboarding/flag'
import { PendingNetworkJoin } from '@/components/community/PendingNetworkJoin'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

// /onboarding/resume's uploadResume action chains a storage upload, text
// extraction, then several LLM/analysis calls (Sonnet resume analysis, market
// reality compute) before returning — the same shape of work dashboard/layout.tsx
// already gives 300s for, but this route had no override and was falling back
// to the platform default, which is short enough to kill the request mid-flight
// and leave the client stuck on "Uploading and analyzing…" forever. 300 is the
// actual ceiling on this project's plan (Hobby + Fluid Compute) — see that
// layout's comment for the same reasoning.
export const maxDuration = 300

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  // Fetched directly (not via getCandidateProfileForUser) — this layout
  // wraps /onboarding/desire itself, and that function redirects
  // session-less visitors to /onboarding/desire, which would self-loop.
  // A brand-new visitor simply has no profile yet; render the stepper with
  // nothing marked done rather than redirecting.
  const user = await getSessionIdentity()

  // An admin, hiring manager, recruiter, or coach landing anywhere under
  // /onboarding (e.g. a password-reset fallback redirect) should never
  // silently get a stray CandidateProfile created — this layout wraps
  // every page below it, so the check has to live here too, not just in
  // the individual pages.
  if (user) {
    await redirectIfNotCandidate(user.id, user.email)
  }

  const profile = user ? await getOrCreateCandidateProfile(user.id) : null
  // The short question bundles draw their own "Step 2 of 5" progress, so the classic four-step bar is not shown.
  // A pre-account visitor has no email yet, so for them only ONBOARDING_BUNDLES decides.
  const bundles = flowOfProfile(profile, user?.email) === 'bundles'

  return (
    <div className="group/onboarding flex min-h-screen flex-col">
      {/* A page that holds a [data-wide] element (the hireability start) gets the wider frame. */}
      <PendingNetworkJoin />
      <header className="border-b border-border">
        <div className="mx-auto max-w-2xl px-6 pt-4 group-has-data-wide/onboarding:max-w-[75rem] group-has-data-wide/onboarding:pb-4">
          <Logo className="text-2xl" />
        </div>
        {!bundles && (
          <OnboardingStepper
            completion={[
              profile?.desireComplete ?? false,
              profile?.resumeStepComplete ?? false,
              !!profile?.onboardingResumeConfirmedAt,
              !!profile?.onboardingLocationConfirmedAt,
            ]}
          />
        )}
      </header>
      <main className="flex flex-1 justify-center px-6 py-12 group-has-data-wide/onboarding:py-8">
        <div className="w-full max-w-2xl group-has-data-wide/onboarding:max-w-6xl">{children}</div>
      </main>
    </div>
  )
}
