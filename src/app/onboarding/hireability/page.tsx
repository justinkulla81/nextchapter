import { inResumeBook } from '@/lib/resume/resume-book'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { prisma } from '@/lib/prisma'
import { redirectIfNotCandidate } from '@/lib/auth/redirect-non-candidate'
import { HireabilityStart } from '@/components/onboarding/HireabilityStart'
import { HIREABILITY_ASK } from '@/lib/onboarding/hireability-shared'
import { CreateAccountForm } from '@/components/onboarding/CreateAccountForm'
import { ExistingAccountNotice } from '@/components/auth/ExistingAccountNotice'
import { ResumeParseProgress } from '@/components/onboarding/bundles/ResumeParseProgress'
import { ResumeParseProblem } from '@/components/onboarding/bundles/ResumeParseProblem'
import { checkAndDeleteDuplicateProfile, findExistingRegisteredAccount } from '@/lib/onboarding/duplicate-check'
import { FIT_JOB_COOKIE, fitJobNext } from '@/lib/jobs/fit-job-cookie'
import { readParseState } from '@/lib/resume/parse-state'
import { parseView } from '@/lib/resume/parse-view'
import { RESUME_NOT_REJECTED } from '@/lib/resume/not-rejected'
import { hireabilityFirst, markHireabilityFirst } from '@/lib/onboarding/hireability'
import { markJoinedWithResume } from '@/lib/onboarding/lead-resume'

export const metadata: Metadata = {
  title: 'Your hireability score',
  description: 'How employers will read your résumé right now. Upload it and see your score in your free account.',
  robots: { index: false },
}

// The hireability flow (owner decision 2026-12-19, docs/onboarding-flow.md): résumé, then the email read from it ("We can’t
// help you if we don’t know you"), then the account link by email. The first login lands on the dashboard with the score
// first; the questions come afterwards, to make the score more accurate. No question is asked before the account.
export default async function HireabilityPage() {
  const user = await getCurrentUser()
  if (user) await redirectIfNotCandidate(user.id, user.email)
  // No session until the upload: the upload action starts the anonymous one.
  const profile = user ? await getOrCreateCandidateProfile(user.id) : null
  const loginNext = fitJobNext((await cookies()).get(FIT_JOB_COOKIE)?.value)
  let rejectedReason: string | undefined

  if (profile) {
    if (profile.registrationCompletedAt) redirect('/dashboard')

    if (profile.duplicateEmailBlockedAt) {
      const existing = profile.email ? await findExistingRegisteredAccount(profile.email, profile.id) : null
      return (
        <Frame title="You already have an account">
          <ExistingAccountNotice needsPassword={!existing?.passwordSetAt} email={profile.email} next={loginNext} />
        </Frame>
      )
    }

    const reading = parseView(readParseState(profile.journeyDetails))
    if (reading.kind === 'processing' || reading.kind === 'failed') {
      return (
        <Frame title="Reading your résumé" lead="Next, tell us where to send your score.">
          {reading.kind === 'processing' ? (
            <ResumeParseProgress fileName={reading.fileName} hireability />
          ) : (
            <ResumeParseProblem fileName={reading.fileName} stalled={reading.stalled} />
          )}
        </Frame>
      )
    }
    if (reading.kind === 'rejected') rejectedReason = reading.reason

    const read =
      profile.resumeStepComplete || (await prisma.resume.count({ where: { candidateId: profile.id, ...RESUME_NOT_REJECTED } })) > 0
    if (read) {
      if (profile.email) {
        const existing = await checkAndDeleteDuplicateProfile(profile.id, profile.email)
        if (existing) {
          return (
            <Frame title="You already have an account">
              <ExistingAccountNotice needsPassword={!existing.passwordSetAt} email={profile.email} next={loginNext} />
            </Frame>
          )
        }
      }
      // A résumé read on another path still takes this flow once they are here: no questions before the account.
      if (!profile.resumeStepComplete) await prisma.candidateProfile.update({ where: { id: profile.id }, data: { resumeStepComplete: true } })
      if (!hireabilityFirst(profile.journeyDetails) || !profile.assessmentComplete) await markHireabilityFirst(profile.id)
      // A light member (opened from a lead email, already a confirmed email user) needs no confirmation link: the read résumé
      // registers them the way one-click membership does, and the hub opens Home on the score.
      if (profile.lightAccountAt && user && !user.is_anonymous) {
        await markJoinedWithResume(profile.id)
        redirect('/onboarding')
      }

      return (
        <CreateAccountForm
          email={profile.email}
          confidentialSearchMode={profile.confidentialSearchMode}
          loginNext={loginNext}
          ask={HIREABILITY_ASK}
        />
      )
    }
  }

  return (
    <HireabilityStart resumeBookOptIn={inResumeBook(profile)} initialError={rejectedReason} />
  )
}

function Frame({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">{title}</h1>
        {lead && <p className="mt-3 text-lg text-muted-foreground">{lead}</p>}
      </div>
      {children}
    </div>
  )
}
