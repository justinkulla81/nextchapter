import type { MarketRealityReport } from '@prisma/client'
import { OutplacementProgramCard } from '@/components/dashboard/OutplacementProgramCard'
import { StaffProgramCard } from '@/components/dashboard/StaffProgramCard'
import { effectiveJourney, effectiveStage, getJourney, getStage } from '@/lib/journey/journey'
import { Suspense } from 'react'
import { FreshJobsPrompt } from '@/components/dashboard/FreshJobsPrompt'
import { MemberInsightPrompt } from '@/components/dashboard/MemberInsightPrompt'
import { after } from 'next/server'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { getDashboardData, getVerifiedSessionUser } from '@/lib/dashboard/get-dashboard-data'
import { generateMarketRealityReport } from '@/lib/reports/market-reality-report'
import { claimReportGeneration } from '@/lib/reports/report-generation-lock'
import { sendMarketRealityReportEmail } from '@/lib/email/send-market-reality-report'
import { getWeeklyProgress } from '@/lib/weekly/cached-progress'
import { HomeNoteAside } from '@/components/dashboard/HomeWeekNumbers'
import { CoachCard } from '@/components/dashboard/weekly-coach/CoachCard'
import { CoachCardsSkeleton, HomeCoachList, HomeEffort } from '@/components/dashboard/weekly-coach/HomeCoachSections'
import { commitCoachShown, loadCoach } from '@/lib/weekly-coach/load'
import { computeProbabilityGrade } from '@/lib/scoring/market-reality/probability'
import { evaluatePassiveToActivePrompt } from '@/lib/dashboard/passive-to-active-prompt'
import { PassiveToActivePromptCard } from '@/components/dashboard/PassiveToActivePromptCard'
import { evaluateStalledSearchPrompt } from '@/lib/dashboard/stalled-search-prompt'
import { StalledSearchPromptCard } from '@/components/dashboard/StalledSearchPromptCard'
import { StalledReaskCard } from '@/components/dashboard/StalledReaskCard'
import { evaluateStalledReask } from '@/lib/dashboard/stalled-reask'
import { loadSearchPlaybook } from '@/lib/dashboard/search-playbook-data'
import { SearchPlaybookCard } from '@/components/dashboard/search-playbook/SearchPlaybookCard'
import { captureServerEvent } from '@/lib/posthog/server'
import {
  getCurrentWeekSprintForRender,
  getSuggestedActions,
  getMondayOfWeek,
  getCandidateWeekNumber,
  type CommittedAction,
} from '@/lib/weekly/sprint'
import { engagementFor } from '@/lib/journey/senior-overlay'
import { SuccessSprintCard } from '@/components/dashboard/SuccessSprintCard'
import { WeeklyFocusCard, WeeklyFocusSkeleton } from '@/components/dashboard/WeeklyFocusCard'
import { getProfileChecklistItems } from '@/lib/weekly/profile-checklist'
import { computeSearchStrategyChecklist } from '@/lib/weekly/search-strategy-checklist'
import { inferIndustriesFromWorkHistory } from '@/lib/onboarding/infer-industries'
import { ReconnectBanner } from '@/components/dashboard/ReconnectBanner'
import { SessionImpactCard } from '@/components/dashboard/SessionImpactCard'
import { getUnviewedSessionImpact } from '@/lib/coach/session-impact'
import { hasSubmittedCoachingOnboardingForm } from '@/lib/coach/onboarding-form'
import { EmailConfirmationBanner } from '@/components/dashboard/EmailConfirmationBanner'
import { PendingEmployerReferenceBanner } from '@/components/dashboard/PendingEmployerReferenceBanner'
import { SeatEndingBanner } from '@/components/dashboard/SeatEndingBanner'
import { EmployerInterestSection } from '@/components/dashboard/EmployerInterestSection'
import { PortfolioAccessRequestSection } from '@/components/dashboard/PortfolioAccessRequestSection'
import { getNeedsFollowUpList } from '@/lib/network/needs-follow-up'
import { getEmailReminders } from '@/lib/network/reminders'
import { DashboardNetworkCard } from '@/components/dashboard/DashboardNetworkCard'
import { PreConnectDailyMessage } from '@/components/dashboard/PreConnectDailyMessage'
import { isGoogleConnectOn } from '@/lib/google/connect-switch'
import { isSearchStrategyGateComplete } from '@/lib/dashboard/access-gate'
import { isLinkedInConnected } from '@/lib/dashboard/linkedin-connection'
import { firstWeekStep } from '@/lib/onboarding/first-week'
import { HomeModule } from '@/components/dashboard/home/HomeModule'
import { HireabilityScoreNote } from '@/components/dashboard/HireabilityScoreNote'
import { hireabilityFirst } from '@/lib/onboarding/hireability-shared'
import { HomeModuleSkeleton } from '@/components/dashboard/home/HomeModuleSkeleton'
import { CARD_DEADLINE_MS, ESSENTIAL_DEADLINE_MS, ESSENTIAL_STATEMENT_MS, mustArriveWithin, timed, timedWithin } from '@/lib/perf/timed'
import { withStatementTimeout } from '@/lib/db/statement-timeout'
import { JobsModule } from '@/components/dashboard/home/JobsModule'
import { LearnModule } from '@/components/dashboard/home/LearnModule'
import { getLearningPaths } from '@/lib/journey/learning-paths-data'
import { nextStep } from '@/lib/journey/learning-paths'
import { ApplyPrompts } from '@/components/dashboard/one-board/ApplyPrompts'
import { loadApplyPrompts } from '@/lib/jobs/my-jobs-data'
import { homeNoticed } from '@/lib/get-noticed/server'
import { getResumeFixes } from '@/lib/reports/market-reality-sections'
import { earlyCareerAudience } from '@/lib/early-career/audience'
import { EarlyCareerHomeModule } from '@/components/dashboard/early-career/EarlyCareerHomeModule'
import { pickHomeNote, simpleNote, withinDaysOf } from '@/lib/redesign/home-note'
import { loadMemberNextStep, nextStepEntry } from '@/lib/workforce/ai-retraining-data'
import { commitShown, loadRelocationPrompt, mightMove } from '@/lib/regions/relocation-prompt-server'
import { promptCopy } from '@/lib/regions/relocation-prompt'
import { notInterestedInRegion, snoozeRelocationPrompt } from './relocate/actions'
import { getUnviewedCoachUpdate } from '@/lib/coach/session-notes-service'
import { withBlockerStep } from '@/lib/personalization/blocker-step'
import { HomeNote } from '@/components/candidate/HomeNote'
import { Squiggle } from '@/components/ui/squiggle'
import { JourneyCard } from '@/components/candidate/JourneyCard'
import { NeedsYou } from '@/components/candidate/NeedsYou'
import { AskVic } from '@/components/candidate/AskVic'
import { HomeFold } from '@/components/candidate/HomeFold'
import { VIC_HOME_QUESTIONS } from '@/lib/constants/coach'
import { JourneyPaths } from '@/components/candidate/JourneyPaths'
import { focusOptions, homePathsRow } from '@/lib/journey/paths'
import { workingNowOf } from '@/lib/journey/intensity'
import { getParallelPaths } from '@/lib/job-reviews/data'
import { FundingHomeCard } from '@/components/dashboard/FundingHomeCard'
import { MarketLine } from '@/components/dashboard/MarketLine'
import { CoachOfferNote } from '@/components/candidate/CoachOfferNote'
import { loadCoachOffer } from '@/lib/coach/offer-data'
import { COACH_OFFER_COPY, COACH_OFFER_HREF } from '@/lib/coach/offer'

// Resolves the candidate's latest report, generating it on demand if the
// registration-time background job hasn't produced one yet, and sending the
// report email if it hasn't gone out — see the comment at its call site.
async function resolveLatestReport(
  candidateId: string,
  existingReport: MarketRealityReport | undefined
): Promise<MarketRealityReport | undefined> {
  let latestReport = existingReport
  if (!latestReport) {
    // Only proceed if we win the claim — otherwise another invocation is
    // already generating (or just generated) this candidate's report, so
    // re-fetch instead of generating a duplicate.
    if (await claimReportGeneration(candidateId)) {
      try {
        await generateMarketRealityReport(candidateId)
      } catch (error) {
        console.error('Failed to generate market reality report on demand:', error)
      }
    }
    latestReport =
      (await prisma.marketRealityReport.findFirst({
        where: { candidateId },
        orderBy: { generatedAt: 'desc' },
      })) ?? undefined
  }
  if (latestReport && !latestReport.emailSentAt) {
    await sendMarketRealityReportEmail(candidateId)
  }
  return latestReport
}

// getUnviewedSessionImpact makes a live, uncached Anthropic call (unlike
// computeProbabilityGrade's market/company-size lookups, this one has no
// self-cache — it's a genuine "show this exact summary once" read, gated on
// marking the session viewed in the same call) whenever a candidate has an
// unviewed coach session from the last 7 days. Isolated in its own Suspense
// boundary so it never blocks the rest of the dashboard, which is otherwise
// all fast Prisma reads.
async function SessionImpactSection({ candidateId }: { candidateId: string }) {
  const sessionImpact = await getUnviewedSessionImpact(candidateId)
  if (!sessionImpact) return null
  return <SessionImpactCard report={sessionImpact} />
}

// Three plain counts for the Jobs module. Saved = on the list and not yet
// applied to; Interviews = the member said they landed one.
async function getHomeJobCounts(candidateId: string) {
  const [saved, applied, interviews] = await Promise.all([
    prisma.jobPosting.count({ where: { candidateId, appliedAt: null } }),
    prisma.jobPosting.count({ where: { candidateId, appliedAt: { not: null } } }),
    prisma.jobPosting.count({ where: { candidateId, interviewLandedAt: { not: null } } }),
  ])
  return { saved, applied, interviews }
}

type HomeProfile = Awaited<ReturnType<typeof getDashboardData>>

// The Home page's slow cards each load their own data inside their own Suspense
// boundary, so the page's shell (title, daily note, banners) paints at once and each
// card fills in as its data arrives, instead of every card waiting on the slowest one.

async function HomeJobsSection({ profile }: { profile: HomeProfile }) {
  const jobCounts = await mustArriveWithin('home', 'jobCounts', profile.id, timed('home', 'jobCounts', profile.id, getHomeJobCounts(profile.id)), ESSENTIAL_DEADLINE_MS)
  return (
    <JobsModule saved={jobCounts.saved} applied={jobCounts.applied} interviews={jobCounts.interviews}>
      <Suspense fallback={null}>
        <FreshJobsPrompt profile={profile} />
      </Suspense>
    </JobsModule>
  )
}

async function HomeNetworkSection({ candidateId }: { candidateId: string }) {
  const [needsFollowUp, priorityContacts] = await Promise.all([
    timedWithin('home', 'needsFollowUp', candidateId, getNeedsFollowUpList(candidateId), [], CARD_DEADLINE_MS),
    timedWithin('home', 'emailReminders', candidateId, getEmailReminders(candidateId), [], CARD_DEADLINE_MS),
  ])
  return (
    <HomeModule
      title="Network"
      action={
        <Link href="/dashboard/network" className="text-sm font-medium text-brand underline underline-offset-4">
          Open Network
        </Link>
      }
    >
      <DashboardNetworkCard followUps={needsFollowUp} priorityContact={priorityContacts[0] ?? null} />
    </HomeModule>
  )
}

// "Did you apply?" for employer applications opened from the board in the last 7 days.
// Get noticed (src/lib/get-noticed/) adds its lines to the same box: "Let <company> know", "viewed by" and the follow-up note.
async function HomeApplyPrompts({ candidateId }: { candidateId: string }) {
  const [prompts, noticed] = await Promise.all([loadApplyPrompts(candidateId).catch(() => []), homeNoticed(candidateId)])
  if (prompts.length === 0 && !noticed.offers.length && !noticed.seen.length && !noticed.nudges.length) return null
  return (
    <ApplyPrompts
      noticed={noticed}
      prompts={prompts.map((p) => ({
        trackedJobId: p.trackedJobId,
        title: p.title,
        companyName: p.companyName,
        clickedOn: p.clickedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }))}
    />
  )
}

async function HomeLearnSection({ candidateId }: { candidateId: string }) {
  const [{ paths, progress }, finished] = await Promise.all([
    timedWithin('home', 'learningPaths', candidateId, getLearningPaths(candidateId), { paths: [], progress: {} as Awaited<ReturnType<typeof getLearningPaths>>['progress'] }, CARD_DEADLINE_MS),
    timedWithin('home', 'learningBadges', candidateId, withStatementTimeout(prisma.learningBadge.count({ where: { candidateId } }), ESSENTIAL_STATEMENT_MS), 0, CARD_DEADLINE_MS),
  ])
  const path = paths[0]
  const step = path ? nextStep(path, progress) : null
  return <LearnModule next={path && step ? { goal: path.goal, step: step.title } : null} finished={finished} />
}

async function HomeWeeklyPlan({
  profile,
  weekNumber,
  weekStartDate,
  bothConnectedUnlocked,
  hasEmailConnection,
  hasCalendarConnection,
  linkedInConnected,
  searchStrategyChecklist,
  completedReferencesCount,
  latestResumeIssueCount,
  journeyNow,
  blockers,
}: {
  profile: HomeProfile
  weekNumber: number
  weekStartDate: Date
  bothConnectedUnlocked: boolean
  hasEmailConnection: boolean
  hasCalendarConnection: boolean
  linkedInConnected: boolean
  searchStrategyChecklist: ReturnType<typeof computeSearchStrategyChecklist>
  completedReferencesCount: number
  latestResumeIssueCount: number
  journeyNow: ReturnType<typeof effectiveJourney>
  /** The redesigned Home answers what gets in the way with the week's first step. Undefined: leave the plan as it is. */
  blockers?: string[]
}) {
  const [weeklyProgress, marketRealityGrade, currentSprint, suggestedActions, profileChecklistItems, resumeFixes] = await Promise.all([
    mustArriveWithin('home', 'weeklyProgress', profile.id, timed('home', 'weeklyProgress', profile.id, getWeeklyProgress(profile.id, weekNumber, profile.privacyTier, profile.confidentialSearchMode)), ESSENTIAL_DEADLINE_MS),
    // The one candidate-facing Market Reality Assessment — computeProbabilityGrade
    // is the single orchestrator (scoring/market-reality/probability.ts);
    // never call computeMarketRealityCompositeGrade directly here, that
    // would be a second, parallel computation of the starting-band input.
    timedWithin('home', 'probabilityGrade', profile.id, computeProbabilityGrade(profile.id), null, CARD_DEADLINE_MS),
    timedWithin('home', 'currentSprint', profile.id, getCurrentWeekSprintForRender(profile.id), null, CARD_DEADLINE_MS),
    timedWithin('home', 'suggestedActions', profile.id, getSuggestedActions(profile.id, weekNumber, { withNudges: true }), [], CARD_DEADLINE_MS),
    timedWithin('home', 'profileChecklist', profile.id, getProfileChecklistItems(profile.id), [], CARD_DEADLINE_MS),
    // Improve Your Market Reality — reuses the same real, point-ranked
    // resume-fix items the Market Reality Report itself shows (see
    // getResumeFixes), not a separate invented list.
    timedWithin('home', 'resumeFixes', profile.id, getResumeFixes(profile.id, profile.marketRealityReports[0]?.resumeRewrites ?? null), null, CARD_DEADLINE_MS),
  ])
  // Pacing is measured against the weekly points target (the ramp), never against
  // whatever the candidate personally committed to — those are different numbers and
  // only points_target should decide pacing.
  const daysElapsedThisWeek = Math.min(
    7,
    Math.max(1, Math.floor((new Date().getTime() - weekStartDate.getTime()) / (1000 * 60 * 60 * 24)) + 1)
  )
  const onTrack = weeklyProgress.weeklyPoints > (weeklyProgress.weeklyPointsTarget * daysElapsedThisWeek) / 7
  const blockerPlan = blockers ? withBlockerStep(suggestedActions, blockers, journeyNow) : null

  return (
    <>
      <Suspense fallback={<WeeklyFocusSkeleton />}>
        <WeeklyFocusCard
          hidePoints={!engagementFor(profile).points}
          candidateId={profile.id}
          locked={!bothConnectedUnlocked}
          hasEmailConnection={hasEmailConnection}
          hasCalendarConnection={hasCalendarConnection}
          linkedInConnected={linkedInConnected}
          weeklyPoints={weeklyProgress.weeklyPoints}
          weeklyPointsTarget={weeklyProgress.weeklyPointsTarget}
        />
      </Suspense>
      <SuccessSprintCard
        hidePoints={!engagementFor(profile).points}
        actions={currentSprint ? (currentSprint.committedActions as unknown as CommittedAction[]) : null}
        suggestedActions={blockerPlan ? blockerPlan.plan : suggestedActions}
        weeklyPoints={weeklyProgress.weeklyPoints}
        weeklyPointsTarget={weeklyProgress.weeklyPointsTarget}
        onTrack={onTrack}
        hasEmailConnection={hasEmailConnection}
        hasCalendarConnection={hasCalendarConnection}
        linkedInConnected={linkedInConnected}
        googleConnectOn={isGoogleConnectOn()}
        profileChecklistItems={profileChecklistItems}
        searchStrategyChecklist={searchStrategyChecklist}
        completedReferencesCount={completedReferencesCount}
        weekStartDate={weekStartDate}
        marketRealityGrade={marketRealityGrade?.probabilityGrade ?? null}
        hasUnresolvedResumeIssues={latestResumeIssueCount > 0 || (resumeFixes !== null && resumeFixes.items.length > 0)}
        title={journeyNow && !getJourney(journeyNow).searching ? 'Your weekly plan' : undefined}
      />
      {blockerPlan?.because && (
        <p className="text-sm text-muted-foreground">
          The first step is there because of what you told us. {blockerPlan.because}{' '}
          <Link href="/dashboard/search-strategy" className="font-medium text-brand underline underline-offset-4">
            Change what gets in the way
          </Link>
        </p>
      )}
    </>
  )
}

export default async function DashboardPage() {
  const profile = await getDashboardData()
  // Journey and stage (src/lib/journey): the header's goal, the plan line, and
  // whether "Has anything changed?" is due at this stage's pace.
  const journeyNow = effectiveJourney(profile)
  const stageNow = effectiveStage(profile)
  // Students, new grads and people up to 5 years in get their own plan module.
  const audience = earlyCareerAudience(profile)
  const completedReferencesCount = profile.references.filter((r) => r.status === 'COMPLETED').length

  // The registration-time after() callback in getDashboardData that
  // normally generates AND emails the first report can get cut off by the
  // platform's function duration before the email step ever runs, leaving
  // a real, generated report permanently unsent. This closes that gap on
  // every load, not just the first, and also covers the case where that
  // background job never even finished generating the report at all.
  // Deferred via after() rather than awaited inline — report generation
  // (an LLM call plus external market-data lookups) is unbounded and must
  // never be able to time out the page itself; nothing on this page reads
  // its result.
  after(() => resolveLatestReport(profile.id, profile.marketRealityReports[0]))

  const weekStartDate = getMondayOfWeek(new Date())
  const weekNumber = await getCandidateWeekNumber(profile.id, weekStartDate)

  // All of these are independent of one another — issuing them together
  // instead of one-by-one turns ~9 sequential round trips into one parallel
  // batch, which is where most of this page's load time was going.
  const [
    user,
    existingBountyClaimCount,
    hasCoachingFormResponse,
    emailConnection,
    calendarConnection,
    passiveToActivePrompt,
    stalledSearchPrompt,
    stalledReask,
    searchPlaybook,
    newCheer,
    coachOffer,
    coach,
  ] = await Promise.all([
    timed('home', 'sessionUser', profile.id, getVerifiedSessionUser()),
    mustArriveWithin('home', 'bountyClaims', profile.id, timed('home', 'bountyClaims', profile.id, withStatementTimeout(prisma.bountyClaim.count({ where: { candidateId: profile.id } }), ESSENTIAL_STATEMENT_MS)), ESSENTIAL_DEADLINE_MS),
    // Prompt 60 — passive fallback for candidates whose consent was granted
    // before this feature existed (or who navigated away before completing
    // the form); the explicit redirects at consent-grant time are the
    // primary path, this just catches anyone who slips past them.
    profile.coachId && profile.coachDossierConsentedAt
      ? timed('home', 'coachingForm', profile.id, hasSubmittedCoachingOnboardingForm(profile.id))
      : Promise.resolve(true),
    mustArriveWithin('home', 'emailConnection', profile.id, timed('home', 'emailConnection', profile.id, withStatementTimeout(prisma.emailConnection.findFirst({ where: { candidateId: profile.id, disconnectedAt: null } }), ESSENTIAL_STATEMENT_MS)), ESSENTIAL_DEADLINE_MS),
    mustArriveWithin('home', 'calendarConnection', profile.id, timed('home', 'calendarConnection', profile.id, withStatementTimeout(prisma.calendarConnection.findFirst({ where: { candidateId: profile.id, disconnectedAt: null } }), ESSENTIAL_STATEMENT_MS)), ESSENTIAL_DEADLINE_MS),
    // §10-12 — read-only trigger check; PassiveToActivePromptCard records
    // "shown" itself once it actually renders (see that component).
    timedWithin('home', 'passiveToActivePrompt', profile.id, evaluatePassiveToActivePrompt(profile.id), null, CARD_DEADLINE_MS),
    // Same read-only, records-on-render contract, for the "hitting your
    // goals but no interviews" nudge — see stalled-search-prompt.ts.
    timedWithin('home', 'stalledSearchPrompt', profile.id, evaluateStalledSearchPrompt(profile.id), null, CARD_DEADLINE_MS),
    // The wider question for a long search with no interviews: what do you want to change? Read-only; the card records itself.
    timedWithin('home', 'stalledReask', profile.id, evaluateStalledReask(profile.id, { hasCoach: !!profile.coachId, earlyCareer: !!audience }), null, CARD_DEADLINE_MS),
    // Journey-aware search plan: what to change at this point in the search.
    // Read-only, no metered calls. See src/lib/journey/search-playbook.ts.
    timedWithin('home', 'searchPlaybook', profile.id, loadSearchPlaybook(profile), null, CARD_DEADLINE_MS),
    prisma.supporterCheer.findFirst({
      where: { seenAt: null, supporter: { candidateId: profile.id } },
      orderBy: { createdAt: 'desc' },
      select: { message: true, supporter: { select: { name: true } } },
    }),
    // Rules only, no model calls: a reason to offer a coach today, or null (src/lib/coach/offer.ts).
    timedWithin('home', 'coachOffer', profile.id, loadCoachOffer(profile).catch(() => null), null, CARD_DEADLINE_MS),
    // This week's one fix, from the member's last 4 weeks (src/lib/weekly-coach/). Rules only, their own rows, bounded reads.
    !journeyNow || getJourney(journeyNow).searching ? timedWithin('home', 'weeklyCoach', profile.id, loadCoach(profile.id).catch((e) => { console.error('Weekly coach unavailable:', e); return null }), null, CARD_DEADLINE_MS) : Promise.resolve(null),
  ])
  const needsCoachingForm = !!profile.coachId && !!profile.coachDossierConsentedAt && !hasCoachingFormResponse

  if (searchPlaybook) {
    const position = searchPlaybook
    after(() =>
      captureServerEvent(profile.id, 'search_playbook_viewed', {
        journey: position.journey,
        weeks: position.clock.weeks,
        basis: position.clock.basis,
        milestoneWeek: position.current?.atWeek ?? null,
        longTermUnemployed: position.isLongTermUnemployed,
      })
    )
  }

  // getResumeFixes (Market Reality Report's resumeRewrites) is null for any
  // candidate whose latest report predates that field or hasn't regenerated
  // since — a real production case where the actual latest resume still has
  // plenty of open findings (Resume.atsFeedback/resultsFeedback/
  // experienceFeedback, the same data /dashboard/resume's own version list
  // reads) that getResumeFixes alone would miss entirely.
  const latestResume = profile.resumes[0]
  const latestResumeIssueCount = latestResume
    ? ([latestResume.atsFeedback, latestResume.resultsFeedback, latestResume.experienceFeedback] as unknown[][])
        .reduce((n, feedback) => n + (Array.isArray(feedback) ? feedback.length : 0), 0)
    : 0
  // Same recency sort + inference as search-strategy/page.tsx so this
  // checklist agrees with what that page actually shows — otherwise a
  // pre-filled-but-unsaved field (e.g. Target industries guessed from work
  // history) would read as "needs updating" here while looking already
  // answered there.
  const workHistoryByRecency = [...profile.workHistory].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1
    return b.startDate.getTime() - a.startDate.getTime()
  })
  const inferredIndustries = inferIndustriesFromWorkHistory(workHistoryByRecency)
  const searchStrategyChecklist = computeSearchStrategyChecklist({ ...profile, inferredIndustries, searching: !journeyNow || getJourney(journeyNow).searching, employed: !!journeyNow && getJourney(journeyNow).employed })

  const showGotHiredCTA = weekNumber >= 2 && existingBountyClaimCount === 0

  // The Get Started gate — same signal SuccessSprintCard's own Get Started
  // group unlocks on. Victoria's weekly focus is grounded in real Gmail/
  // Calendar/LinkedIn-derived activity, so there's nothing honest for her to
  // say before both are connected.
  const linkedInConnected = isLinkedInConnected(profile)
  // While Google connect is off (until CASA, src/lib/google/connect-switch.ts) nothing here waits on a connection: Victoria's weekly
  // advice and the rest are open, and the connect-accounts note is not shown.
  const googleConnectOn = isGoogleConnectOn()
  const bothConnectedUnlocked = !googleConnectOn || (!!emailConnection && !!calendarConnection && linkedInConnected)

  // Takes priority over PreConnectDailyMessage below — a candidate who just
  // earned the Market Reality Assessment badge (their first-ever badge, in
  // practice) hasn't seen the Badges shelf yet, so badgesLastSeenCount is
  // still null. That self-clears the moment they view it (see
  // MarkBadgesViewedOnMount), so this only ever shows once.
  const showReportReadyMessage = profile.marketRealityReports.length > 0 && profile.badgesLastSeenCount === null

  const firstWeek = firstWeekStep(profile.registrationCompletedAt)

  // The redesigned Home (docs/candidate-redesign.md): a greeting, your journey, one note, your week, and
  // the modules you act from. Replaces the stage chip, the daily message box, the first-week card, the
  // engagement card and the recruiter goal card, which are now the one note or live on other pages.
  // Paths next to the main focus: one row and the focus switch in the journey card. Fail-soft: no row if the lookup fails.
  const pathKinds = await getParallelPaths(profile.id).catch(() => null)
  const pathSignals = { main: journeyNow, journeyDetails: profile.journeyDetails, kinds: pathKinds, workingNow: workingNowOf(profile.journeyDetails), interimInterest: profile.interimConsultingInterest }
  const pathsRow = homePathsRow(pathSignals)
  const searching = !journeyNow || getJourney(journeyNow).searching
  const firstName = profile.firstName ?? 'there'
  // The coach sent a session summary the member has not opened: the in-app notice (fail-soft; null if nothing or no table).
  const coachUpdate = await getUnviewedCoachUpdate(profile.id)
  // The day-one invitation to Find your strengths: first two weeks, until one area is finished. One indexed count (fail-soft).
  const inFirstTwoWeeks = withinDaysOf(profile.registrationCompletedAt, 14)
  const findStrengths = inFirstTwoWeeks
    ? (await prisma.strengthReflection.count({ where: { candidateId: profile.id, completedAt: { not: null } } }).catch(() => 1)) === 0
    : false
  // "Your next step" for members who came in through rapid response or a layoff sign-up in a region (src/lib/workforce/ai-retraining.ts):
  // the closest local role with open jobs, and a retraining seat when their role is highly AI-exposed. Read only for those members,
  // from stored figures, within the badge deadline; nothing for everyone else.
  const memberNext = nextStepEntry(profile.journeyDetails)
    ? await timedWithin('home', 'nextStep', profile.id, loadMemberNextStep(profile.id, profile.journeyDetails).catch(() => null), null)
    : null
  // "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): a partner region hiring in the member's field, only for members
  // who said they would move (a check on the profile already read). From the region board's shared snapshot, within the badge deadline.
  const relocPrompt = mightMove(profile)
    ? await timedWithin('home', 'relocationPrompt', profile.id, loadRelocationPrompt(profile, 'home').catch(() => null), null)
    : null
  const note = pickHomeNote({
    needsCoachingForm,
    hireabilityScore: hireabilityFirst(profile.journeyDetails) && !isSearchStrategyGateComplete(profile),
    needsResume: profile.resumes.length === 0,
    searchStrategyIncomplete: !isSearchStrategyGateComplete(profile),
    reportReady: showReportReadyMessage,
    coachUpdate: !!coachUpdate,
    findStrengths,
    accountsNotConnected: !bothConnectedUnlocked,
    coachOffer: !!coachOffer,
    stalledReask: !!stalledReask,
    weeklyCoach: coach && !coach.acted ? (coach.view.kind === 'new' ? 'start' : 'fix') : null,
    stalledSearch: !!stalledSearchPrompt,
    passiveToActive: !!passiveToActivePrompt,
    nextStep: !!memberNext,
    firstWeek,
    relocationPrompt: !!relocPrompt,
    gotHired: showGotHiredCTA,
    searchPlaybook: !!searchPlaybook,
  })
  if (note === 'weekly_coach' && coach) {
    const c = coach
    after(async () => {
      captureServerEvent(profile.id, 'weekly_coach_shown', { kind: c.view.kind, surface: 'home', weekStart: c.weekStart.toISOString().slice(0, 10) })
      await commitCoachShown(profile.id, c).catch(() => null)
    })
  }
  if (note === 'coach_offer' && coachOffer) {
    const offer = coachOffer
    after(() => captureServerEvent(profile.id, 'coach_offer_shown', { reason: offer.reason, senior: offer.facts.senior, daysSearching: offer.facts.daysSearching, journey: journeyNow, stage: stageNow }))
  }
  after(() => captureServerEvent(profile.id, 'home_note_shown', { kind: note, journey: journeyNow, stage: stageNow, weekNumber, audience, redesign: true }))
  if (note === 'next_step' && memberNext) {
    const m = memberNext
    after(() => {
      const props = { institutionId: m.institutionId, rapidResponseId: m.rapidResponseId, targetSoc: m.note.targetSoc, retrainingId: m.note.retrainingId, aiExposed: m.aiExposed }
      captureServerEvent(profile.id, 'next_step_shown', props)
      if (m.note.retrainingId) captureServerEvent(profile.id, 'retraining_seat_offered', props)
    })
  }
  const nextStepNote = note === 'next_step' && memberNext ? { title: memberNext.note.title, why: memberNext.note.why, startLabel: memberNext.note.startLabel, startHref: memberNext.note.startHref, whyDetail: memberNext.note.whyDetail } : null
  const relocPick = note === 'relocation_prompt' && relocPrompt ? relocPrompt : null
  const reloc = relocPick?.match ?? null
  const relocCopy = reloc ? promptCopy(reloc, 'home') : null
  // Shown: its week counts toward going quiet (4 weeks with no response), or the check-in is recorded (relocation-prompt.ts).
  if (relocPick) after(() => commitShown(profile.id, relocPick, 'home').catch(() => null))
  const relocNote = relocCopy ? { title: relocCopy.title, why: relocCopy.why, startLabel: relocCopy.startLabel, startHref: relocCopy.startHref, whyDetail: relocCopy.whyDetail } : null
  // "Not now" waits a week on the server too; "Not interested in <region>" is for good.
  const noteExtras = reloc && relocCopy
    ? { onNotNow: snoozeRelocationPrompt.bind(null, reloc.region, 'home'), alsoDismiss: { label: relocCopy.notInterestedLabel, action: notInterestedInRegion.bind(null, reloc.region, 'home') } }
    : {}
  const plain = nextStepNote ?? relocNote ?? simpleNote(note, { firstName, firstWeek, motivations: profile.motivations, coachFirstName: coachUpdate?.coachFirstName })
  const toneSet = profile.coachingStylePreference !== null
  // The week's hours sit in "Your effort this week" for members who search and see points (the senior overlay hides them).
  const showPoints = searching && engagementFor(profile).points
  const weekProps = { candidateId: profile.id, weekNumber, privacyTier: profile.privacyTier, confidentialSearchMode: profile.confidentialSearchMode }
  return (
    <div className="space-y-6">
      {user && !user.email_confirmed_at && user.email && <EmailConfirmationBanner email={user.email} />}
      <PendingEmployerReferenceBanner candidateEmail={user?.email ?? null} />
      <Suspense fallback={null}>
        <SeatEndingBanner candidateId={profile.id} />
      </Suspense>

      <header className="space-y-1.5">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          Hello, {firstName}
          {searching ? ` · Week ${weekNumber} of your search` : ''}
        </p>
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-4xl">
          {journeyNow ? getJourney(journeyNow).goal : <>NextChapter&apos;s goal is to get you a job. Let&apos;s go!</>}
        </h1>
        <Squiggle className="mt-1" />
      </header>

      {plain ? (
        <HomeNote
          kind={note}
          variant="paper"
          asideSlot={showPoints ? <Suspense fallback={null}><HomeNoteAside {...weekProps} /></Suspense> : undefined}
          {...plain}
          {...noteExtras}
        />
      ) : (
        <>
          {note === 'hireability_score' && (
            <Suspense fallback={<HireabilityScoreNote grade={null} fixHref={HIREABILITY_FIX_HREF} questionsHref={HIREABILITY_QUESTIONS_HREF} />}>
              <HomeHireabilityScore candidateId={profile.id} />
            </Suspense>
          )}
          {note === 'connect_accounts' && (
            <PreConnectDailyMessage firstName={firstName} hasEmailConnection={!!emailConnection} hasCalendarConnection={!!calendarConnection} linkedInConnected={linkedInConnected} />
          )}
          {note === 'weekly_coach' && coach && <CoachCard view={coach.view} />}
          {note === 'coach_offer' && coachOffer && <CoachOfferNote reason={coachOffer.reason} href={COACH_OFFER_HREF} {...COACH_OFFER_COPY[coachOffer.reason]} />}
          {note === 'stalled_reask' && stalledReask && <StalledReaskCard weeks={stalledReask.weeks} options={stalledReask.options} />}
          {note === 'stalled_search' && stalledSearchPrompt && <StalledSearchPromptCard {...stalledSearchPrompt} />}
          {note === 'passive_to_active' && passiveToActivePrompt && <PassiveToActivePromptCard trigger={passiveToActivePrompt.trigger} />}
          {note === 'search_playbook' && searchPlaybook && <SearchPlaybookCard position={searchPlaybook} />}
          {note === 'culture_survey' && (
            <Suspense fallback={null}>
              <MemberInsightPrompt candidateId={profile.id} />
            </Suspense>
          )}
        </>
      )}

      {searching && (
        <Suspense fallback={<CoachCardsSkeleton />}>
          <HomeCoachList candidateId={profile.id} />
          <HomeEffort {...weekProps} showPoints={showPoints} streak={profile.currentStreak} />
        </Suspense>
      )}

      <AskVic suggestions={[...(searching ? VIC_HOME_QUESTIONS.searching : VIC_HOME_QUESTIONS.notSearching)]} />

      <NeedsYou page="home">
        <OutplacementProgramCard candidateId={profile.id} />
        <StaffProgramCard candidateId={profile.id} />
        {engagementFor(profile).dailyApplicationPrompts && (
          <Suspense fallback={null}>
            <HomeApplyPrompts candidateId={profile.id} />
          </Suspense>
        )}
        <Suspense fallback={null}>
          <FundingHomeCard profile={profile} />
        </Suspense>
        {newCheer && (
          <section role="status" className="space-y-1 rounded-xl border border-success/40 bg-success/5 p-6">
            <p className="text-xs font-semibold tracking-wide text-success uppercase">A cheer for you</p>
            <p className="text-base">{newCheer.message}</p>
            <p className="text-sm text-muted-foreground">
              From {newCheer.supporter.name}.{' '}
              <Link href="/dashboard/supporters" className="font-medium text-brand underline underline-offset-4">
                See your supporters
              </Link>
            </p>
          </section>
        )}
        <EmployerInterestSection candidateId={profile.id} />
        <PortfolioAccessRequestSection candidateId={profile.id} />
        <ReconnectBanner candidateId={profile.id} returnTo="/dashboard" variant="link" />
      </NeedsYou>

      <div className="grid gap-6 lg:grid-cols-3">
        <Suspense fallback={<HomeModuleSkeleton title="Jobs" rows={3} />}>
          <HomeJobsSection profile={profile} />
        </Suspense>
        <Suspense fallback={<HomeModuleSkeleton title="Network" />}>
          <HomeNetworkSection candidateId={profile.id} />
        </Suspense>
        <Suspense fallback={<HomeModuleSkeleton title="Learn" />}>
          <HomeLearnSection candidateId={profile.id} />
        </Suspense>
      </div>

      {audience && (
        <Suspense fallback={null}>
          <EarlyCareerHomeModule audience={audience} profile={profile} />
        </Suspense>
      )}

      <HomeFold title="Your full plan and points" event="home_plan_toggled">
        <Suspense fallback={<WeeklyFocusSkeleton />}>
          <HomeWeeklyPlan
            profile={profile}
            weekNumber={weekNumber}
            weekStartDate={weekStartDate}
            bothConnectedUnlocked={bothConnectedUnlocked}
            hasEmailConnection={!!emailConnection}
            hasCalendarConnection={!!calendarConnection}
            linkedInConnected={linkedInConnected}
            searchStrategyChecklist={searchStrategyChecklist}
            completedReferencesCount={completedReferencesCount}
            latestResumeIssueCount={latestResumeIssueCount}
            journeyNow={journeyNow}
            blockers={profile.blockers}
          />
        </Suspense>
      </HomeFold>

      <HomeFold title="Your journey" event="home_journey_toggled">
        <JourneyCard
          journey={journeyNow ? getJourney(journeyNow).label : 'Your journey'}
          since={searching ? `Week ${weekNumber} of your search` : stageNow ? getStage(stageNow).label : ''}
          facts={[]}
          changes={[]}
          changeHref="/dashboard/privacy"
          paths={pathsRow ? <JourneyPaths row={pathsRow} options={focusOptions(pathSignals)} main={journeyNow ?? ''} /> : undefined}
          market={
            <Suspense fallback={null}>
              <MarketLine member={profile} surface="home" />
            </Suspense>
          }
          tune={toneSet && profile.changePacePreference ? undefined : { text: 'Two answers tune your week: how hard to push, and how fast to move.', action: 'Answer two questions', href: '/dashboard/search-strategy' }}
        />
      </HomeFold>

      <Suspense fallback={null}>
        <SessionImpactSection candidateId={profile.id} />
      </Suspense>
    </div>
  )
}

const HIREABILITY_FIX_HREF = '/dashboard/market-reality'
const HIREABILITY_QUESTIONS_HREF = '/dashboard/search-strategy'

// The hireability score on the first login (résumé-first members). The same grade the rest of Home reads, inside the card's deadline;
// null while the résumé analysis is still running, and the card looks again.
async function HomeHireabilityScore({ candidateId }: { candidateId: string }) {
  const grade = await timedWithin('home', 'hireabilityGrade', candidateId, computeProbabilityGrade(candidateId), null, CARD_DEADLINE_MS)
  return <HireabilityScoreNote grade={grade?.probabilityGrade ?? null} fixHref={HIREABILITY_FIX_HREF} questionsHref={HIREABILITY_QUESTIONS_HREF} />
}
