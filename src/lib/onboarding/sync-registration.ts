import 'server-only'
import { sendWaitingApplicationsFor } from '@/lib/careers/hiring-wall'
import { after } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { prisma } from '@/lib/prisma'
import type { CandidateProfile } from '@prisma/client'
import { captureServerEvent } from '@/lib/posthog/server'
import { findExistingRegisteredAccount, removeUnregisteredDuplicates } from '@/lib/onboarding/duplicate-check'
import { findIdentityMatchesForCandidate } from '@/lib/onboarding/identity-match'
import { findCrmInviteMatches, inferLeadSource } from '@/lib/candidates/lead-source'
import { applyReferralCookie } from '@/lib/candidates/referral'
import { claimSavedJobs, recordLeadConversion } from '@/lib/leads/claim-saved-jobs'
import { claimEmployerFollows } from '@/lib/company-tracker/follow-from-email'
import { noteLeadConversion } from '@/lib/leads/lifecycle/conversion'
import { lightAccountQuestionsDone } from '@/lib/onboarding/progress'
import { joinedWithResume } from '@/lib/onboarding/lead-resume'
import { readParseState } from '@/lib/resume/parse-state'

// Registration completes the moment the candidate's Supabase auth user
// stops being anonymous — whether via clicking the "create your account"
// confirmation link, clicking a reminder-email magic link, Google OAuth, or
// classic email+password signup. Rather than hook every one of those entry
// points individually, we opportunistically sync the cached
// `registrationCompletedAt` flag (used for fast dashboard/report gating)
// against the live session's `is_anonymous` value wherever a profile is
// fetched for an authenticated request. Returns whether this call just
// transitioned the profile to registered, so the caller can trigger
// one-time side effects (report generation).
export async function syncRegistrationCompletion(
  user: User,
  profile: CandidateProfile
): Promise<{ profile: CandidateProfile; justRegistered: boolean }> {
  // Google identity linking (SecureAccountForm's "Connect Google instead")
  // redirects straight to the OAuth provider, so there's no reliable moment
  // in that flow to stamp passwordSetAt directly — catch it here instead,
  // the same opportunistic way registrationCompletedAt itself is caught.
  if (!profile.passwordSetAt && user.identities?.some((i) => i.provider === 'google')) {
    profile = await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { passwordSetAt: new Date() },
    })
  }

  // A real candidate only ever stops being anonymous at the very last
  // onboarding step (create-account), which itself refuses to run until
  // assessmentComplete is already true (see onboarding/create-account/
  // page.tsx) — so requiring it here changes nothing for any normal user.
  // It guards against the one edge case that doesn't go through that path:
  // an account created directly (e.g. an admin-side recreation) that's
  // non-anonymous from birth but has done none of the actual onboarding —
  // without this, that shape gets stamped "registered" immediately, while
  // every step-completion flag stays false, and pages that gate on one but
  // not the other end up redirecting a candidate in circles.
  if (
    user.is_anonymous ||
    profile.registrationCompletedAt ||
    profile.duplicateEmailBlockedAt ||
    !profile.assessmentComplete
  ) {
    return { profile, justRegistered: false }
  }

  // A light account (opened from a follow-up email, owner decision 2026-11-18) is a real email user from the start, and the
  // first question already sets assessmentComplete. Stamping it then would skip every question after the first (the hub sends
  // a registered profile on to the finish screen), so it registers only once the questions before the account step are done.
  // One-click membership (owner decision 2026-11-19): a light account that joined with the résumé it sent registers once that
  // résumé has been read (never while the reading runs), with the questions left for later.
  const resumeMember = !!profile.lightAccountAt && joinedWithResume(profile.journeyDetails) && profile.resumeStepComplete && readParseState(profile.journeyDetails)?.status !== 'processing'
  if (profile.lightAccountAt && !resumeMember && !lightAccountQuestionsDone(profile, user.email)) {
    return { profile, justRegistered: false }
  }

  // The Supabase auth user itself has already been confirmed as
  // non-anonymous at this point (email confirmed, or a Google identity
  // linked) — that can't be undone here. What we still control is whether
  // THIS profile gets treated as a second, real account for someone who
  // already has one: if the now-confirmed email matches another registered
  // candidate, refuse to complete registration and flag it instead, so the
  // create-account page can send them to log into their existing account
  // rather than silently building a duplicate. `user.email` (not
  // `profile.email`, which is only ever resume-derived) is the authoritative
  // address here, since it's the one Supabase just confirmed.
  const confirmedEmail = user.email ?? profile.email
  if (confirmedEmail) {
    const existing = await findExistingRegisteredAccount(confirmedEmail, profile.id)
    if (existing) {
      const blocked = await prisma.candidateProfile.update({
        where: { id: profile.id },
        data: { duplicateEmailBlockedAt: new Date() },
      })
      captureServerEvent(blocked.id, 'duplicate_account_blocked', { email: confirmedEmail })
      return { profile: blocked, justRegistered: false }
    }
  }

  const updated = await prisma.candidateProfile.update({
    where: { id: profile.id },
    data: { registrationCompletedAt: new Date(), email: confirmedEmail ?? undefined },
  })

  captureServerEvent(updated.id, 'account_created', { email: updated.email ?? undefined })

  // This real person may already exist elsewhere — a reference, a coach/
  // recruiter invite lead, or someone else's outreach/LinkedIn contact.
  // Exact email matches link automatically; weaker ones are flagged for admin review.
  // Failure here must never block registration itself finishing.
  if (confirmedEmail) {
    // Earlier or parallel onboarding attempts for this email that never registered are now redundant. Behind the
    // response, and best effort: it must never hold up or break registration.
    after(() => removeUnregisteredDuplicates(updated.id, confirmedEmail).catch((error) => console.error('Failed to remove duplicate profiles:', error)))
    const fullName = [updated.firstName, updated.lastName].filter(Boolean).join(' ').trim() || null
    after(() =>
      findIdentityMatchesForCandidate(updated.id, confirmedEmail, fullName).catch((error) =>
        console.error('Failed to check for candidate identity matches:', error)
      )
    )
  }

  // Someone the admin invited from the CRM, and how this person found us —
  // both best-effort, neither may block registration.
  // A referral link's cookie is read here, in the request, before the deferred work runs.
  const referralApplied = await applyReferralCookie(updated.id)
  // Jobs they saved on a public job page before signing up land in their saved jobs. Read in the
  // request (the cookie), best effort.
  await claimSavedJobs(updated.id, confirmedEmail ?? null).catch((error) => console.error('Failed to claim saved jobs:', error))
  // Employer pages' "openings by email" boxes they used with this email become companies they follow.
  await claimEmployerFollows(updated.id, confirmedEmail ?? null).catch((error) => console.error('Failed to claim employer follows:', error))
  // An application to work at NextChapter that was waiting for this account goes to the hiring team.
  after(() => sendWaitingApplicationsFor(updated.id).catch((error) => console.error('Failed to send a waiting career application:', error)))
  await recordLeadConversion(updated.id, confirmedEmail ?? null).catch((error) => console.error('Failed to record lead conversion:', error))
  await noteLeadConversion(updated.id, confirmedEmail ?? null).catch((error) => console.error('Failed to note lead conversion:', error))
  after(async () => {
    await findCrmInviteMatches(updated.id).catch((error) => console.error('Failed to check CRM invites:', error))
    if (!referralApplied) await inferLeadSource(updated.id).catch((error) => console.error('Failed to infer lead source:', error))
  })

  return { profile: updated, justRegistered: true }
}

