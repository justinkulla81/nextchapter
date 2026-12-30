import type { ComponentType } from 'react'
import { LightAccountReady, LightSavedJobs } from './light-account'
import { HomeToday, ProgressBuilt, ProgressTimeline } from './home'
import { HireabilityScoreC, HireabilityScorePending } from './hireability-score'
import { HomeTodayShort, HomeTodayShortQuiet, HomeTodayPaper } from './home-short'
import { NetworkShort, NetworkTracker } from './network-short'
import { LearnShort, LearnLibrary } from './learn-short'
import { LearnPlanEmptyLive, LearnPlanLive } from './learn-plan-live'
import { JobsShort, JobsMine } from './jobs-short'
import { MarketIntelFull, MarketIntelLocked } from './market-intel'
import { CommunityShort } from './community-short'
import { PremiumShort, PersonalShort } from './leftovers-short'
import { NetworkOverviewMock, CloseCircle } from './network'
import { FindJobs } from './jobs-find'
import { FindLookingFor } from './jobs-looking-for'
import { FindSimple } from './jobs-simple'
import { QualityGateDirect, QualityGateAll, QualityGateNoDirect } from './jobs-quality-gate'
import { FindFromPublicSearch } from './jobs-from-public'
import { FindJobsLive, MyJobsLive, MyJobsEmptyLive } from './jobs-find-live'
import { FindUnpostedLive, FindUnpostedEmptyLive, FindUnpostedErrorLive, FindIndependentLive, FindIndependentNewLive, FindIndependentOfferLive, FindResourcesLive, FindResourcesOptedInLive } from './jobs-find-parts-live'
import { FindUnposted, FindIndependent, FindResources, MyJobs, Companies, CompanyProfile, MarketYours, MarketPay, MarketLocal, MarketPivot, Interviews, Offers } from './jobs-more'
import { PayChartLive, CompanySectionsLive, CompanyCultureEmptyLive, InterviewTabsLive, InWorkLive, FormsLive } from './jobs-leftovers-live'
import { InterviewHub, InterviewHubNew, InterviewQuestion, InterviewFollowUp, InterviewReveal } from './strength-interview'
import { CompaniesLive, MarketLive, PayLive, ResumeLive, StrengthsLive, WhyHireGapsLive, WhyHirePitchLive, WhyHireNewLive, WhyHireNewPitchLive, LocalLive, InterviewsLive } from './jobs-redesign-live'
import { PeopleYouKnow, AlumniGroups, IndustryFunction, RecruitersCircle, NetworkThisWeek, Messages } from './network-more'
import { LearnSkills, LearnVideos, ProfileMock, ResumeMock, WhyHireMe, HowIWork, WhatRecruitersSee, DocumentsMock, MembershipMock, HelpTalk, HelpScams, HelpQuestions } from './learn-help'
import { HomeEntrepreneur, HomeTimeOff, HomeCareerChange, HomeFractional, HomeStalled, CheckIn, TailoredForYou } from './personalization'
import { TuneQuestion, TuneDone, DeepDiveIntro, ReceiptHome, ReceiptNetwork } from './questionnaire'
import { TrackRecordRound, TrackRecordIntro, TrackRecordDone, HowIPerformRound, HowIPerformDone } from './rounds'
import { CandidatePlusUnlock, WeeklyEmail, OnboardingSituation, FirstWeek, EmptyJobs, EmptyNetwork, EmptyEffort, OnboardingMoney, AccountMoney } from './moments'
import { MoneyRunway, MoneyDeadlines, MoneyEntrepreneur } from './money'
import { CareerStoryShortMock, CareerStoryShortEmpty } from './career-story'
import { PeopleNew, PeopleFull, MoveWithPlaces, MoveEmpty } from './people-move-short'
import { RelocationPlannerSolo, RelocationPlannerPartner, RelocationPlannerNoHome } from './relocation-planner'
import { RelocationStandOut, JobFromAway } from './relocation-standout'
import { RelocationPlannerLiveSolo, RelocationPlannerLivePartner, RelocationPlannerLiveNoRole, JobFromAwayLive } from './relocation-planner-live'
import { StatsTabsMock } from './stats-tabs'
import { SearchStrategySimple } from './strategy'
import { WidenStrategyPreview } from './widen-strategy'
import { CareerHighPointPreview } from './career-high-point'
import { StrategyNegotiationLive, StrategyNegotiationEmptyLive } from './strategy-negotiation-live'
import { SearchStrategyApplicationMatch, ApplicationMatchFew } from './application-match'
import { NotFoundCandidate, NotFoundAdmin } from './not-found'
import { AdminSkillsMatch } from './admin-skills-match'
import { CrmToday } from './crm-today'
import { CheckInUnlock } from './checkin-unlock'
import { CollegeNewGrad } from './college-newgrad'
import { CollegeJourney } from './college-journey'
import { MarketReportShort } from './report-short'
import { WorkHelpMock } from './work-help'
import { ExposureMarketReport, ExposureSearchStrategy, ExposurePivots, ExposureLearn } from './ai-exposure'
import { HomeSeniorCoachOffer, HomeNetworkingCoachOffer, HomePivotCoachOffer } from './coach-offer'
import { ScopeBroaderFirst, ScopeEverythingQuestion, ScopeNarrow } from './search-scope'
import { PortalHeaders } from './portal-headers'
import { PortalLiveRecruiter, PortalLiveWorkforce, PortalLiveCoachHome } from './portal-live-frame'
import { PortalLookEmployer, PortalLookHigherEd, PortalLookWorkforce, PortalLookRecruiter, PortalLookCoach } from './portal-look'
import { PublicNavPreview } from './public-nav'
import { Refresh2027Home, Refresh2027LaidOff, Refresh2027Outplacement } from './refresh-2027'
import { BoardBidsLive, CompetitorWinsLive } from './bids-live'
import { WorkforcePeerCompare } from './workforce-peer-compare'
import { TalentDemandPreview } from './talent-demand'
import { ApplicantTrackerPreview, CareersPublicPreview, CareersSetupPreview, EmployerPlanPreview, MarketPreview, MemberDirectoryPreview, OrgEmployerPlansPreview, TalentSearchPreview, TeamPreview } from './employer-plans'
import { MemberValueEmailPreview, MemberValuePortalPreview } from './member-value-report'
import { ApplyCheckOfferPreview, ApplyCheckPreview, CandidateWeeklyNoticedPreview, EmployerApplicantsNoticedPreview, EmployerWeeklyNoticedPreview, FlaggedDossierPreview, HomeNoticedPreview, OrgWebhooksPreview } from './get-noticed'
import { PartnerInvite, PartnerYourPeople, PartnerMoving, PartnerMovingAsk, PartnerMovingWorth } from './partner'
import { CoachSessionPrep, CoachSessionNotes } from './coach-session'
import { CoachWhatCandidateSees } from './coach-candidate'
import { CoachSchedulingConnected, CoachSchedulingEmpty, CoachSchedulingBroken } from './coach-scheduling'
import { FundingLive } from './funding-live'
import { ApplyHelperLive } from './apply-helper-live'
import { BestPlacesAll, BestPlacesCriterion } from './best-places'
import { ComparePlacesJobless, ComparePlacesEmployed, ComparePlacesLife, ComparePlacesEmpty, ComparePlacesNoCity } from './compare-places-live'
import { HomePathsOpen, HomePathsWaiting, HomePathsNone } from './home-paths'
import { RoleFeed, RoleFeedQuiet } from './role-feed'
import { RoleNetworkAsk, FunctionNetworkAsk, IndustryNetworkAsk } from './peer-network'
import { PublicLookWorkforce, PublicLookHigherEd, PublicLookRecruiter } from './public-look'
import { WorkforceSituations } from './workforce-situations'
import { CompanyLandingBuyout, CompanyLandingLayout, CompanyLandingNeither } from './company-landing'
import { StartPlanLive, StartHelpLive, GraduationLive, ReaskLive, OtherPathsSchoolLive } from './start-grad-live'
import { OtherPathsNeedLive, OtherPathsBusyLive } from './other-paths-live'
import { BuyPlanLive, BuyPlanNewLive, BuyFindLive, BuyFinancingLive, BuyTrainingLive } from './buy-business-live'
import { BenefitsNetworkLive, CoachMatchLive, CommunityLive, ContactDetailLive, ContactsFiltersLive, ContactsLive, MessagesLive, PrivacyLive, ProfileLive } from './network-account-live'
import { OrgAdminCollege, OrgAdminNonprofit, OrgAdminWorkforce, HigherEdAlumni, HigherEdCareer, WorkforceHubDashboard, WorkforceHubLayoffs } from './marketing-org'
import { HiringDashboard, HiringEvidenceBrief, HiringRoles, EmployeesLearning, EmployeesRetention, EmployeesEnroll, OutplacementReporting, OutplacementRoster, OutplacementCompliance } from './marketing-employer'
import { CoachClients, CoachBrief, CoachSessionLog } from './marketing-coach'
import { RecruiterPacket, RecruiterSearch, RecruiterPipeline, RecruiterInbound, RecruiterCandidates, RecruiterCandidateStatus } from './marketing-recruiter'

import { AdvisoryBoardsNone, AdvisoryBoardsAdvisory } from './advisory-boards-live'
import { FollowingCompanies, FollowingEvents, FollowingEmails, FollowingSkills } from './following'
import { BeFoundQuiet, BeFoundPublic, SeniorMenuCompare } from './be-found-live'

const CoachMatchShortlistLive = () => <CoachMatchLive step="shortlist" />
const ContactsEmptyLive = () => <ContactsLive empty />

export interface Mockup {
  /** The address after /dev-preview/. */
  path: string
  place: string
  title: string
  /** The live page(s) this replaces or absorbs. */
  replaces: string
  Component: ComponentType
}

export const MOCKUPS: Mockup[] = [
  { path: 'company-page/buyout', place: 'Public pages', title: 'Company page, buyout version (Microsoft sample)', replaces: '/layoffs/company/<slug> for a buyout', Component: CompanyLandingBuyout },
  { path: 'company-page/layoff', place: 'Public pages', title: 'Company page, layoff version (Microsoft sample)', replaces: '/layoffs/company/<slug> with WARN notices', Component: CompanyLandingLayout },
  { path: 'company-page/neither', place: 'Public pages', title: 'Company page, no layoff or buyout (Costco sample)', replaces: '/layoffs/company/<slug> with neither', Component: CompanyLandingNeither },
  { path: 'refresh-2027/home', place: 'Public pages', title: '2027 refresh: home page (sample data)', replaces: 'removes the video, the two-tab "Not ready to sign up?" section, both AI sections, rankings and the topic link cloud; adds the score sample and the shared footer', Component: Refresh2027Home },
  { path: 'refresh-2027/laid-off', place: 'Public pages', title: '2027 refresh: laid-off page (sample data)', replaces: '/start/laid-off: the text-only page; adds a first-week plan sample and three deadlines', Component: Refresh2027LaidOff },
  { path: 'refresh-2027/outplacement', place: 'Public pages', title: '2027 refresh: outplacement page, the shared organization template (sample data)', replaces: '/outplacement: its own header and footer, the second hero button, plan cards, two of three screens and the long contact form', Component: Refresh2027Outplacement },
  { path: 'public-look/workforce', place: 'Public pages', title: 'Workforce board page, shared look (sample data)', replaces: '/workforce-boards, /job-centers, /economic-development pages', Component: PublicLookWorkforce },
  { path: 'public-look/situations', place: 'Public pages', title: 'Place and board pages: situation choice, board offer and name sharing (sample data)', replaces: '/places and /workforce-boards asks, onboarding Where step, privacy settings', Component: WorkforceSituations },
  { path: 'public-look/higher-ed', place: 'Public pages', title: 'College page, shared look (sample data)', replaces: '/higher-education pages', Component: PublicLookHigherEd },
  { path: 'public-look/recruiter', place: 'Public pages', title: 'Search firm page, shared look (sample data)', replaces: '/search-firms pages', Component: PublicLookRecruiter },
  { path: 'marketing/coach-clients', place: 'Partner pages', title: 'Coach: client list (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: CoachClients },
  { path: 'marketing/coach-pre-session-brief', place: 'Partner pages', title: 'Coach: pre-session brief (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: CoachBrief },
  { path: 'marketing/coach-session-log', place: 'Partner pages', title: 'Coach: full client view and session log (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: CoachSessionLog },
  { path: 'marketing/higher-education-admin-overview', place: 'Partner pages', title: 'Higher education: admin overview of the free workspace (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OrgAdminCollege },
  { path: 'marketing/higher-education-alumni-workspace', place: 'Partner pages', title: 'Higher education: alumni relations workspace (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: HigherEdAlumni },
  { path: 'marketing/higher-education-career-caseload', place: 'Partner pages', title: 'Higher education: career services caseload (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: HigherEdCareer },
  { path: 'marketing/workforce-admin-overview', place: 'Partner pages', title: 'Workforce: admin overview of the free workspace (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OrgAdminWorkforce },
  { path: 'marketing/nonprofit-admin-overview', place: 'Partner pages', title: 'Nonprofit: admin overview of the free workspace (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OrgAdminNonprofit },
  { path: 'marketing/workforce-hub-dashboard', place: 'Partner pages', title: 'Workforce: program dashboard (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: WorkforceHubDashboard },
  { path: 'marketing/workforce-hub-layoffs', place: 'Partner pages', title: 'Workforce: layoffs with seats (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: WorkforceHubLayoffs },
  { path: 'marketing/hiring-dashboard', place: 'Partner pages', title: 'Hiring: dashboard (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: HiringDashboard },
  { path: 'marketing/hiring-evidence-brief', place: 'Partner pages', title: 'Hiring: candidate evidence brief (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: HiringEvidenceBrief },
  { path: 'marketing/hiring-roles', place: 'Partner pages', title: 'Hiring: roles and team (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: HiringRoles },
  { path: 'marketing/employees-learning', place: 'Partner pages', title: 'Employees: learning and development reporting (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: EmployeesLearning },
  { path: 'marketing/employees-retention', place: 'Partner pages', title: 'Employees: retention view (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: EmployeesRetention },
  { path: 'marketing/employees-enroll', place: 'Partner pages', title: 'Employees: enroll people (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: EmployeesEnroll },
  { path: 'marketing/outplacement-reporting', place: 'Partner pages', title: 'Outplacement: reporting (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OutplacementReporting },
  { path: 'marketing/outplacement-roster', place: 'Partner pages', title: 'Outplacement: roster (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OutplacementRoster },
  { path: 'marketing/outplacement-compliance', place: 'Partner pages', title: 'Outplacement: compliance record (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: OutplacementCompliance },
  { path: 'marketing/recruiter-submission-packet', place: 'Partner pages', title: 'Recruiter: submission packet and export (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterPacket },
  { path: 'marketing/recruiter-search', place: 'Partner pages', title: 'Recruiter: candidate search (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterSearch },
  { path: 'marketing/recruiter-inbound-page', place: 'Partner pages', title: 'Recruiter: the firm’s résumé page (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterInbound },
  { path: 'marketing/recruiter-candidates', place: 'Partner pages', title: 'Recruiter: candidates with stage and next step (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterCandidates },
  { path: 'marketing/recruiter-candidate-status', place: 'Partner pages', title: 'Recruiter: one candidate, pipeline and shared status (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterCandidateStatus },
  { path: 'marketing/recruiter-pipeline', place: 'Partner pages', title: 'Recruiter: feedback and placement (sample data)', replaces: 'screenshot for the public partner pages; nothing live', Component: RecruiterPipeline },
  { path: 'rankings/best-places', place: 'Public pages', title: 'Best places for white-collar professionals (sample data)', replaces: 'new ranking; adds the criteria section, removes nothing', Component: BestPlacesAll },
  { path: 'rankings/best-places-criterion', place: 'Public pages', title: 'One best-places criterion: housing (sample data)', replaces: 'new ranking; adds the link back to the overall list', Component: BestPlacesCriterion },
  { path: 'jobs/live/compare-places', place: 'Jobs', title: 'Compare places: out of work, two places (sample data)', replaces: 'new page; adds one entry under Market and pay, removes nothing', Component: ComparePlacesJobless },
  { path: 'jobs/live/compare-places-employed', place: 'Jobs', title: 'Compare places: employed, two places (sample data)', replaces: 'new page', Component: ComparePlacesEmployed },
  { path: 'jobs/live/compare-places-life', place: 'Jobs', title: 'Compare places: just for life there (sample data)', replaces: 'new page', Component: ComparePlacesLife },
  { path: 'jobs/live/compare-places-empty', place: 'Jobs', title: 'Compare places: nothing chosen yet (sample data)', replaces: 'new page', Component: ComparePlacesEmpty },
  { path: 'jobs/live/compare-places-no-city', place: 'Jobs', title: 'Compare places: no city on the profile (sample data)', replaces: 'new page', Component: ComparePlacesNoCity },
  { path: 'coach/session-prep', place: 'Coach', title: 'Before you meet Dana: one prep page from what she shares', replaces: 'the pre-session brief and the Coaching Notes panel, read before a session', Component: CoachSessionPrep },
  { path: 'coach/session-notes', place: 'Coach', title: 'Notes during and after: capture, Meet import, reviewed summary, follow-ups, interests', replaces: 'LogSessionForm (free-text notes and directives) and the notes summary card', Component: CoachSessionNotes },
  { path: 'coach/candidate-view', place: 'Coach', title: 'What Dana sees after a session: steps, topics, summary, message', replaces: 'the directives list on /dashboard/my-coaching', Component: CoachWhatCandidateSees },
  { path: 'coach/scheduling', place: 'Coach', title: 'Calendar and booking: your own Google Calendar, connected', replaces: '/support/coach/booking (shared NextChapter calendar, availability form)', Component: CoachSchedulingConnected },
  { path: 'coach/scheduling-not-connected', place: 'Coach', title: 'Calendar and booking: not connected yet', replaces: 'the first-run state of /support/coach/booking', Component: CoachSchedulingEmpty },
  { path: 'coach/scheduling-disconnected', place: 'Coach', title: 'Calendar and booking: Google access lost', replaces: 'new (no error state today)', Component: CoachSchedulingBroken },
  { path: 'network/found/quiet', place: 'Network', title: 'Be found: quiet version (Confidential Search Mode on)', replaces: 'new tab in Network', Component: BeFoundQuiet },
  { path: 'network/found/public', place: 'Network', title: 'Be found: public version', replaces: 'new tab in Network', Component: BeFoundPublic },
  { path: 'network/found/advisory', place: 'Network', title: 'Advisory and boards: before they say where they are', replaces: 'new tab in Network (inside Be found)', Component: AdvisoryBoardsNone },
  { path: 'network/found/advisory-has-advised', place: 'Network', title: 'Advisory and boards: has advised, health and education', replaces: 'new tab in Network (inside Be found)', Component: AdvisoryBoardsAdvisory },
  { path: 'network/found/senior-menu', place: 'Network', title: 'Senior overlay: menu order, standard vs senior leader', replaces: 'the order and emphasis of existing menu entries', Component: SeniorMenuCompare },
  { path: 'jobs/find/scope-broader', place: 'Jobs', title: 'Find a job: search scope Broader, with the once-only pivot message', replaces: 'the Narrow / Wide buttons (BreadthToggle) in Filters and views', Component: ScopeBroaderFirst },
  { path: 'jobs/find/scope-everything', place: 'Jobs', title: 'Find a job: search scope Everything, with the exploring question', replaces: 'the Narrow / Wide buttons (BreadthToggle) in Filters and views', Component: ScopeEverythingQuestion },
  { path: 'jobs/find/jobs-short', place: 'Jobs', title: 'Find a job, shortened: search, scope, then the jobs (sample data)', replaces: 'the intro, the Job board / My jobs tab pair (merged into the parts row), the reconnect and Google prompts above the list (now Needs you), the pivot message, question and options (now Where we are looking), the market-size and market-line blocks (now one line), and the tune strip above the list (now one line below)', Component: JobsShort },
  { path: 'jobs/mine/jobs-short', place: 'Jobs', title: 'My jobs: one list with the next step, tracker folded (sample data)', replaces: 'the tracker stats, trends, efficiency and conversion cards shown open under the list', Component: JobsMine },
  { path: 'jobs/market/intel', place: 'Jobs', title: 'Who is hiring and what it pays: one comp headline, company rows that say why (sample data)', replaces: '/dashboard/market-intelligence: the three icon cards, the 7-column table, the No data provider connected empty state, and the Insider network, Contact data and Board and advisory cards (now one line each in a fold)', Component: MarketIntelFull },
  { path: 'jobs/market/intel-locked', place: 'Jobs', title: 'Who is hiring and what it pays: lower access level (sample data)', replaces: 'three dashed Locked feature boxes inside cards; now three one-line rows', Component: MarketIntelLocked },
  { path: 'jobs/find/widen', place: 'Jobs', title: 'Widen your search: where the jobs are, what else to look for, your skills for it (sample data)', replaces: 'new: the first Broader / Everything tap on the board opens this instead of only switching', Component: WidenStrategyPreview },
  { path: 'jobs/find/scope-narrow', place: 'Jobs', title: 'Find a job: search scope Narrow (home only)', replaces: 'the Narrow / Wide buttons (BreadthToggle) in Filters and views', Component: ScopeNarrow },
  { path: 'jobs/apply-helper', place: 'Jobs', title: 'Apply helper: install page', replaces: 'new (no install page today)', Component: ApplyHelperLive },
  { path: 'learn/funding-live', place: 'Learn', title: 'Funding you qualify for: the built page (sample data)', replaces: 'the code that ships, fed sample data', Component: FundingLive },
  { path: 'jobs/market/ai-exposure-report', place: 'Jobs', title: 'AI exposure: your market reality', replaces: 'the “AI is reshaping this work” line in the market report', Component: ExposureMarketReport },
  { path: 'home/tailored/ai-exposure-strategy', place: 'Home', title: 'AI exposure: search strategy', replaces: 'the “AI skills” line under open roles', Component: ExposureSearchStrategy },
  { path: 'learn/path/ai-exposure-pivots', place: 'Learn', title: 'AI exposure: career pivots', replaces: 'the “AI task exposure” line on each pivot role', Component: ExposurePivots },
  { path: 'learn/learn/ai-exposure', place: 'Learn', title: 'AI exposure: what to learn next', replaces: 'the generic “AI Training” description line', Component: ExposureLearn },
  { path: 'home/hireability-score', place: 'Home', title: 'First login on the hireability flow: the score in the place of today’s note (sample data)', replaces: 'today’s note (the search-strategy note) until the questions are answered', Component: HireabilityScoreC },
  { path: 'home/hireability-score-pending', place: 'Home', title: 'First login, score still being worked out (sample data)', replaces: 'today’s note', Component: HireabilityScorePending },
  { path: 'home/today', place: 'Home', title: 'Your week', replaces: '/dashboard', Component: HomeToday },
  { path: 'home/today-short', place: 'Home', title: 'Your week, shortened: one next step, a Needs you strip, three modules (sample data)', replaces: 'the journey card, weekly focus, sprint and the stack of program, funding, employer-interest, portfolio, reconnect and session-impact cards above Jobs, Network and Learn; Unlocks moves to Effort and results', Component: HomeTodayShort },
  { path: 'home/today-paper', place: 'Home', title: 'Your week on paper: the note signed by Victoria with a handwritten aside, the minutes as one number (sample data)', replaces: "the white note card's Cue pill and the minutes line in the eyebrow; no card is added", Component: HomeTodayPaper },
  { path: 'home/today-short-quiet', place: 'Home', title: 'Your week, shortened: nothing pending (sample data)', replaces: 'the same stack; the Needs you strip is absent', Component: HomeTodayShortQuiet },
  { path: 'home/paths/open', place: 'Home', title: 'Your journey: paths and focus switch (sample data)', replaces: 'the “What this changes for you” list, for members with active paths', Component: HomePathsOpen },
  { path: 'home/paths/waiting', place: 'Home', title: 'Your journey: paths wait at 3 hours a week (sample data)', replaces: 'the “What this changes for you” list, for members with active paths', Component: HomePathsWaiting },
  { path: 'home/paths/none', place: 'Home', title: 'Your journey: no active paths (unchanged)', replaces: 'nothing', Component: HomePathsNone },
  { path: 'home/progress/stats-tabs', place: 'Home', title: 'Your stats: four tabs by purpose (sample data)', replaces: '/dashboard/stats?view=all: one long page of cards with a Jump to section bar; now Progress, Leaderboards, This week and How you feel, each loading only its own data', Component: StatsTabsMock },
  { path: 'home/progress/built', place: 'Home', title: 'Effort and results: what you’ve built', replaces: '/dashboard/stats (badges and leaderboards removed)', Component: ProgressBuilt },
  { path: 'home/progress/timeline', place: 'Home', title: 'Effort and results: your search timeline', replaces: 'new', Component: ProgressTimeline },
  { path: 'network/circles/overview-short', place: 'Network', title: 'Your network, shortened: one next move, one list of five circles (sample data)', replaces: 'the ring diagram, the separate Moments section (now a bar on the circle it belongs to), and the tune strip above the heading (now one line below)', Component: NetworkShort },
  { path: 'network/circles/know-tabs', place: 'Network', title: 'People you know: Who to contact, Tracking, Plan (sample data)', replaces: '/dashboard/network?view=all, about 17 stacked blocks; priority, follow-up, backchannel, alumni and recruiter cards become one list', Component: NetworkTracker },
  { path: 'network/circles/overview', place: 'Network', title: 'Your network: all circles', replaces: '/dashboard/network', Component: NetworkOverviewMock },
  { path: 'network/circles/close', place: 'Network', title: 'Close circle', replaces: '/dashboard/supporters, /dashboard/my-coaching', Component: CloseCircle },
  { path: 'jobs/find/quality-gate', place: 'Jobs', title: 'Find a job, quality gate: employer listings first, recruiters and job boards one tap away (sample data)', replaces: 'nothing on the page is removed: the two-button switch (From employers / Employers and recruiters) is the only addition. Behind it, listings that hide the employer, junk boards, and job-board copies of a job the employer lists itself stop appearing; the job row keeps its one fact line, now naming where the listing is from', Component: QualityGateDirect },
  { path: 'jobs/find/quality-gate-all', place: 'Jobs', title: 'Find a job, quality gate: recruiter and job-board listings included (sample data)', replaces: 'the same page with the switch on Employers and recruiters', Component: QualityGateAll },
  { path: 'jobs/find/quality-gate-empty', place: 'Jobs', title: 'Find a job, quality gate: no employer listing matches yet (sample data)', replaces: 'the empty state of the list when only recruiter and job-board listings match', Component: QualityGateNoDirect },
  { path: 'jobs/find/jobs', place: 'Jobs', title: 'Find a job: list and detail', replaces: '/dashboard/find-my-job, /dashboard/jobs/ID', Component: FindJobs },
  { path: 'jobs/find/unposted', place: 'Jobs', title: 'Find a job: not posted yet', replaces: 'Likely openings on /dashboard/find-my-job', Component: FindUnposted },
  { path: 'jobs/find/independent', place: 'Jobs', title: 'Find a job: independent work', replaces: 'Independent work toolkit on /dashboard/find-my-job', Component: FindIndependent },
  { path: 'jobs/find/resources', place: 'Jobs', title: 'Find a job: resources', replaces: 'Job boards, résumé book, guides on /dashboard/find-my-job', Component: FindResources },
  { path: 'jobs/mine', place: 'Jobs', title: 'My jobs', replaces: '/dashboard/find-my-job?tab=my_jobs', Component: MyJobs },
  { path: 'jobs/find/from-public', place: 'Jobs', title: 'Find a job, arriving from a public search: same search box, results at once, each ranked for you (sample data)', replaces: 'the plain "Find a job" headline when a public search is carried in (the real page already lists the jobs before the tune strip and filters)', Component: FindFromPublicSearch },
  { path: 'jobs/find/jobs-live', place: 'Jobs', title: 'Find a job: the built list and detail (sample data)', replaces: 'the code that ships, fed sample data', Component: FindJobsLive },
  { path: 'jobs/find/unposted-live', place: 'Jobs', title: 'Find a job: not posted yet, built (sample data)', replaces: 'the code that ships, fed sample data', Component: FindUnpostedLive },
  { path: 'jobs/find/unposted-empty-live', place: 'Jobs', title: 'Find a job: not posted yet, nothing yet (sample data)', replaces: 'the code that ships, fed sample data', Component: FindUnpostedEmptyLive },
  { path: 'jobs/find/unposted-error-live', place: 'Jobs', title: 'Find a job: not posted yet, could not load (sample data)', replaces: 'the code that ships, fed sample data', Component: FindUnpostedErrorLive },
  { path: 'jobs/find/independent-live', place: 'Jobs', title: 'Find a job: independent work, built (sample data)', replaces: 'the code that ships, fed sample data', Component: FindIndependentLive },
  { path: 'jobs/find/independent-new-live', place: 'Jobs', title: 'Find a job: independent work, just starting (sample data)', replaces: 'the code that ships, fed sample data', Component: FindIndependentNewLive },
  { path: 'jobs/find/independent-offer-live', place: 'Jobs', title: 'Find a job: independent work, define your offer (sample data)', replaces: 'the code that ships, fed sample data', Component: FindIndependentOfferLive },
  { path: 'jobs/find/resources-live', place: 'Jobs', title: 'Find a job: resources, built (sample data)', replaces: 'the code that ships, fed sample data', Component: FindResourcesLive },
  { path: 'jobs/find/resources-in-book-live', place: 'Jobs', title: 'Find a job: resources, résumé in the book (sample data)', replaces: 'the code that ships, fed sample data', Component: FindResourcesOptedInLive },
  { path: 'jobs/mine-live', place: 'Jobs', title: 'My jobs: the built list (sample data)', replaces: 'the code that ships, fed sample data', Component: MyJobsLive },
  { path: 'jobs/mine-empty-live', place: 'Jobs', title: 'My jobs: nothing yet (sample data)', replaces: 'the code that ships, fed sample data', Component: MyJobsEmptyLive },
  { path: 'jobs/companies', place: 'Jobs', title: 'Companies', replaces: '/dashboard/companies, /dashboard/company-tracker', Component: Companies },
  { path: 'jobs/companies/profile', place: 'Jobs', title: 'Company profile', replaces: '/dashboard/companies/[slug]', Component: CompanyProfile },
  { path: 'jobs/market/market', place: 'Jobs', title: 'Market: your market', replaces: '/dashboard/market, market-reality, market-intelligence', Component: MarketYours },
  { path: 'jobs/market/pay', place: 'Jobs', title: 'Market: know your worth', replaces: '/dashboard/pay', Component: MarketPay },
  { path: 'jobs/market/local', place: 'Jobs', title: 'Market: local market', replaces: '/dashboard/local-market', Component: MarketLocal },
  { path: 'jobs/live/companies', place: 'Jobs', title: 'Companies (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: CompaniesLive },
  { path: 'jobs/live/market', place: 'Jobs', title: 'Your market (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: MarketLive },
  { path: 'jobs/live/pay', place: 'Jobs', title: 'Know your worth (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: PayLive },
  { path: 'jobs/live/local', place: 'Jobs', title: 'Local market (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: LocalLive },
  { path: 'jobs/live/resume', place: 'Jobs', title: 'Résumé (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: ResumeLive },
  { path: 'jobs/live/whyhire', place: 'Jobs', title: 'Why hire me (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: StrengthsLive },
  { path: 'jobs/live/strengths-discover', place: 'Jobs', title: 'Find your strengths: the six areas', replaces: 'nothing; new', Component: InterviewHub },
  { path: 'jobs/live/strengths-discover-new', place: 'Jobs', title: 'Find your strengths: not started', replaces: 'nothing; new', Component: InterviewHubNew },
  { path: 'jobs/live/strengths-question', place: 'Jobs', title: 'Find your strengths: a question', replaces: 'nothing; new', Component: InterviewQuestion },
  { path: 'jobs/live/strengths-followup', place: 'Jobs', title: 'Find your strengths: the follow-up', replaces: 'nothing; new', Component: InterviewFollowUp },
  { path: 'jobs/live/strengths-reveal', place: 'Jobs', title: 'Find your strengths: an area done', replaces: 'nothing; new', Component: InterviewReveal },
  { path: 'jobs/live/whyhire-gaps', place: 'Jobs', title: 'Why hire me: Close the gaps (sample data)', replaces: 'the Show more on /dashboard/strengths', Component: WhyHireGapsLive },
  { path: 'jobs/live/whyhire-pitch', place: 'Jobs', title: 'Why hire me: Your pitch (sample data)', replaces: 'nothing; new part', Component: WhyHirePitchLive },
  { path: 'jobs/live/whyhire-new', place: 'Jobs', title: 'Why hire me: a new member (sample data)', replaces: 'the "Not enough evidence yet" state', Component: WhyHireNewLive },
  { path: 'jobs/live/whyhire-new-pitch', place: 'Jobs', title: 'Why hire me: no pitch yet (sample data)', replaces: 'nothing; new part', Component: WhyHireNewPitchLive },
  { path: 'jobs/live/interviews', place: 'Jobs', title: 'Interviews (the built page, sample data)', replaces: 'the code that ships, fed sample data', Component: InterviewsLive },
  { path: 'jobs/live/pay-chart', place: 'Jobs', title: 'Know your worth: the advertised-pay chart (sample data)', replaces: 'the code that ships, fed sample data', Component: PayChartLive },
  { path: 'jobs/live/company-sections', place: 'Jobs', title: 'Company profile: hiring history, culture, how to get hired (sample data)', replaces: 'the code that ships, fed sample data', Component: CompanySectionsLive },
  { path: 'jobs/live/company-empty', place: 'Jobs', title: 'Company profile: nothing yet (sample data)', replaces: 'the code that ships, fed sample data', Component: CompanyCultureEmptyLive },
  { path: 'jobs/live/interview-tabs', place: 'Jobs', title: 'Interviews: tabs 2 to 5 (sample data)', replaces: 'the code that ships, fed sample data', Component: InterviewTabsLive },
  { path: 'jobs/live/in-work-overview', place: 'Jobs', title: 'In-work: overview (sample data)', replaces: 'the code that ships, fed sample data', Component: () => <InWorkLive tab="overview" /> },
  { path: 'jobs/live/in-work-impact', place: 'Jobs', title: 'In-work: impact log (sample data)', replaces: 'the code that ships, fed sample data', Component: () => <InWorkLive tab="impact" /> },
  { path: 'jobs/live/in-work-prep', place: 'Jobs', title: 'In-work: review prep (sample data)', replaces: 'the code that ships, fed sample data', Component: () => <InWorkLive tab="prep" /> },
  { path: 'jobs/live/in-work-raise', place: 'Jobs', title: 'In-work: raise and promotion (sample data)', replaces: 'the code that ships, fed sample data', Component: () => <InWorkLive tab="raise" /> },
  { path: 'jobs/live/in-work-feedback', place: 'Jobs', title: 'In-work: feedback and outcome (sample data)', replaces: 'the code that ships, fed sample data', Component: () => <InWorkLive tab="feedback" /> },
  { path: 'jobs/live/forms', place: 'Jobs', title: 'Forms: conversation, hire outcome, résumé upload (sample data)', replaces: 'the code that ships, fed sample data', Component: FormsLive },
  { path: 'learn/path/roles', place: 'Learn', title: 'Market: other roles you could do', replaces: '/dashboard/pivot-paths, /dashboard/pivot', Component: MarketPivot },
  { path: 'jobs/interviews', place: 'Jobs', title: 'Interviews', replaces: '/dashboard/interview-prep, /dashboard/review-prep', Component: Interviews },
  { path: 'jobs/offers', place: 'Jobs', title: 'Offers', replaces: '/dashboard/got-hired, /dashboard/in-work', Component: Offers },
  { path: 'network/circles/know', place: 'Network', title: 'People you know', replaces: '/dashboard/network/contacts, /dashboard/references', Component: PeopleYouKnow },
  { path: 'network/circles/alumni', place: 'Network', title: 'Alumni and groups', replaces: '/dashboard/groups, /dashboard/universities, /dashboard/past-jobs', Component: AlumniGroups },
  { path: 'network/circles/industry', place: 'Network', title: 'Industry and function', replaces: '/dashboard/community', Component: IndustryFunction },
  { path: 'network/circles/recruiters', place: 'Network', title: 'Recruiters', replaces: '/dashboard/recruiter-requests', Component: RecruitersCircle },
  { path: 'network/week', place: 'Network', title: 'This week', replaces: '/dashboard/network/this-week, /dashboard/network/follow-ups', Component: NetworkThisWeek },
  { path: 'network/messages', place: 'Network', title: 'Messages', replaces: '/dashboard/messages', Component: Messages },
  { path: 'learn/start-a-business/plan', place: 'Learn', title: 'Start a business: your plan (sample data)', replaces: 'new', Component: StartPlanLive },
  { path: 'learn/start-a-business/help', place: 'Learn', title: 'Start a business: get help (sample data)', replaces: 'new', Component: StartHelpLive },
  { path: 'learn/early-career/graduation', place: 'Learn', title: 'Before you graduate (sample data)', replaces: 'new section on /dashboard/early-career', Component: GraduationLive },
  { path: 'learn/stalled-reask/card', place: 'Learn', title: 'Stalled-search re-ask (sample data)', replaces: 'new Home note', Component: ReaskLive },
  { path: 'learn/other-paths/school', place: 'Learn', title: 'Your other paths: going back to school (sample data)', replaces: 'new', Component: OtherPathsSchoolLive },
  { path: 'learn/other-paths/need', place: 'Learn', title: 'Your other paths: needs income soon (sample data)', replaces: 'new: parallel paths', Component: OtherPathsNeedLive },
  { path: 'learn/other-paths/busy', place: 'Learn', title: 'Your other paths: side work, buying, way back (sample data)', replaces: 'new: parallel paths', Component: OtherPathsBusyLive },
  { path: 'learn/buy-a-business/plan', place: 'Learn', title: 'Buy a business: your plan (sample data)', replaces: 'new: the 12th journey', Component: BuyPlanLive },
  { path: 'learn/buy-a-business/start', place: 'Learn', title: 'Buy a business: before starting (sample data)', replaces: 'new: the 12th journey', Component: BuyPlanNewLive },
  { path: 'learn/buy-a-business/find', place: 'Learn', title: 'Buy a business: find businesses (sample data)', replaces: 'new: the 12th journey', Component: BuyFindLive },
  { path: 'learn/buy-a-business/financing', place: 'Learn', title: 'Buy a business: pay for it (sample data)', replaces: 'new: the 12th journey', Component: BuyFinancingLive },
  { path: 'learn/buy-a-business/training', place: 'Learn', title: 'Buy a business: learn (sample data)', replaces: 'new: the 12th journey', Component: BuyTrainingLive },
  { path: 'jobs/following/companies', place: 'Jobs', title: 'What you follow: companies (sample data)', replaces: '/dashboard/company-tracker', Component: FollowingCompanies },
  { path: 'jobs/following/skills', place: 'Jobs', title: 'What you follow: skills (sample data)', replaces: 'new; reads SkillWatch. Adds one tab, removes nothing', Component: FollowingSkills },
  { path: 'jobs/following/events', place: 'Jobs', title: 'What you follow: events (sample data)', replaces: 'new; reads ConferenceInterest', Component: FollowingEvents },
  { path: 'jobs/following/emails', place: 'Jobs', title: 'What you follow: email updates (sample data)', replaces: 'new', Component: FollowingEmails },
  { path: 'learn/learn/plan-empty-live', place: 'Learn', title: 'Skills and courses with Add to my plan, before anything is added (the built page, sample data)', replaces: 'the See the course button on each row (the title is the link) and nothing else', Component: LearnPlanEmptyLive },
  { path: 'learn/learn/plan-live', place: 'Learn', title: 'Skills and courses with Your plan (the built page, sample data)', replaces: 'the See the course button on each row (the title is the link)', Component: LearnPlanLive },
  { path: 'learn/learn/skills-short', place: 'Learn', title: 'Skills and courses, shortened: Start the course above the fold (sample data)', replaces: 'the header intro, the always-open AI box (now behind Why this first), and the tune strip above the heading (now one line below)', Component: LearnShort },
  { path: 'learn/learn/library-tabs', place: 'Learn', title: 'Every course, tool and guide: four tabs (sample data)', replaces: '/dashboard/learning?all=1, about 17 stacked blocks; conditional prompts go to a Needs you strip', Component: LearnLibrary },
  { path: 'learn/learn/skills', place: 'Learn', title: 'Skills and courses', replaces: '/dashboard/learning', Component: LearnSkills },
  { path: 'learn/learn/videos', place: 'Learn', title: 'Videos and webinars', replaces: '/dashboard/webinars', Component: LearnVideos },
  { path: 'account/profile', place: 'Account', title: 'Profile', replaces: '/dashboard/profile, complete-profile', Component: ProfileMock },
  { path: 'jobs/apply/resume', place: 'Jobs', title: 'Résumé', replaces: '/dashboard/resume, resume/studio, resume/walkthrough', Component: ResumeMock },
  { path: 'jobs/apply/whyhire', place: 'Jobs', title: 'Why hire me', replaces: '/dashboard/strengths, track-record', Component: WhyHireMe },
  { path: 'network/circles/people-new', place: 'Network', title: 'Your people, nobody yet: one Invite someone with a supporter / partner choice (sample data)', replaces: '/dashboard/supporters: two open invite forms stacked (Invite your partner, then Invite someone), the intro, and the weekly-note promise written twice', Component: PeopleNew },
  { path: 'network/circles/people-full', place: 'Network', title: 'Your people, with supporters, a partner and cheers: Invite someone is one button (sample data)', replaces: '/dashboard/supporters: the invite form at the bottom below the lists', Component: PeopleFull },
  { path: 'network/circles/move-places', place: 'Network', title: 'Your move plan: places as rows, Add a place on a button (sample data)', replaces: '/dashboard/move-plan: the always-open add form, and the 8-line place cards', Component: MoveWithPlaces },
  { path: 'network/circles/relocation-planner', place: 'Network', title: 'Relocation planner: places ranked for you, with a partner invite (sample data)', replaces: '/dashboard/move-plan: the empty Add the places intro, the Invite your partner line under the places, and the market page Open to a move switch (now a link here)', Component: RelocationPlannerSolo },
  { path: 'network/circles/relocation-planner-partner', place: 'Network', title: 'Relocation planner with a partner: how each place fits you both (sample data)', replaces: '/dashboard/move-plan with a partner: places the two of you add by hand', Component: RelocationPlannerPartner },
  { path: 'network/circles/relocation-planner-no-home', place: 'Network', title: 'Relocation planner, no home city yet (sample data)', replaces: '/dashboard/move-plan with no city: costs compared with the United States', Component: RelocationPlannerNoHome },
  { path: 'jobs/market/relocation-planner-live', place: 'Jobs', title: 'Relocation planner, the built page: real metros, costs and programs, made-up job counts', replaces: '/dashboard/move-plan Places and costs as the first tab', Component: RelocationPlannerLiveSolo },
  { path: 'jobs/market/relocation-planner-live-partner', place: 'Jobs', title: 'Relocation planner, the built page, with a partner who shares their work', replaces: '/dashboard/move-plan with a partner', Component: RelocationPlannerLivePartner },
  { path: 'jobs/market/relocation-planner-live-no-role', place: 'Jobs', title: 'Relocation planner, the built page, role not known yet', replaces: 'none (new state)', Component: RelocationPlannerLiveNoRole },
  { path: 'jobs/market/relocation-standout', place: 'Jobs', title: 'Relocation planner: where you would stand out, the cities in your search, and applying from out of town (sample data)', replaces: 'the Most jobs for you button (folded into Best for you)', Component: RelocationStandOut },
  { path: 'jobs/find/job-from-away-live', place: 'Jobs', title: 'A job in another city, the built help: applying from out of town (sample contact and help)', replaces: 'none: one collapsed line under What to do next', Component: JobFromAwayLive },
  { path: 'jobs/find/job-from-away', place: 'Jobs', title: 'A job in another city: applying from out of town (sample data)', replaces: 'the generic Are you willing to relocate? answer in the apply kit, for jobs outside the member area', Component: JobFromAway },
  { path: 'network/circles/move-empty', place: 'Network', title: 'Your move plan, no places yet (sample data)', replaces: '/dashboard/move-plan with no places: the form is open', Component: MoveEmpty },
  { path: 'learn/path/story-short', place: 'Learn', title: 'Career story: the story and one action, where it could go, one fold (the built page, sample data)', replaces: '/dashboard/my-career: the outline Add a chapter button, the privacy badge, the phase bar and list shown together on every door, the always-open pause calculator and People like you (now one fold), and the doors, pause and peers cards under an empty story', Component: CareerStoryShortMock },
  { path: 'learn/path/story-short-empty', place: 'Learn', title: 'Career story, shortened: no history yet (sample data)', replaces: 'the empty card plus the doors, pause and peers cards below it', Component: CareerStoryShortEmpty },
  { path: 'learn/know', place: 'Learn', title: 'How I work', replaces: '/dashboard/skills-assessments, how-i-perform', Component: HowIWork },
  { path: 'account/visibility', place: 'Account', title: 'What recruiters see', replaces: '/dashboard/recruiter-report, privacy', Component: WhatRecruitersSee },
  { path: 'account/documents', place: 'Account', title: 'Documents', replaces: '/dashboard/documents', Component: DocumentsMock },
  { path: 'account/membership', place: 'Account', title: 'Alumni plan', replaces: '/dashboard/alumni-plan', Component: MembershipMock },
  { path: 'help/talk', place: 'Help', title: 'Talk to someone', replaces: '/dashboard/support', Component: HelpTalk },
  { path: 'help/work', place: 'Help', title: 'A hard situation at work (the real screens, sample answers)', replaces: 'new: for people considering leaving', Component: WorkHelpMock },
  { path: 'help/scams', place: 'Help', title: 'Scam watch', replaces: '/dashboard/scam-watch', Component: HelpScams },
  { path: 'help/questions', place: 'Help', title: 'Questions and feedback', replaces: '/dashboard/help', Component: HelpQuestions },
  { path: 'home/tailored', place: 'Home', title: 'Improve your search', replaces: 'new: every personalization in one place', Component: TailoredForYou },
  { path: 'home/strategy/application-match', place: 'Home', title: 'Search strategy: your applications, match and gaps (sample data)', replaces: 'new section; the unlock card moves into More about your search', Component: SearchStrategyApplicationMatch },
  { path: 'home/strategy/application-match-few', place: 'Home', title: 'Applications match: two applications, failed add (sample data)', replaces: 'the same section, early and error states', Component: ApplicationMatchFew },
  { path: 'help/not-found', place: 'Help', title: 'Page not found: signed-in member (the built view)', replaces: 'the default Next.js 404', Component: NotFoundCandidate },
  { path: 'admin/not-found', place: 'Admin', title: 'Page not found: admin (the built view)', replaces: 'the default Next.js 404', Component: NotFoundAdmin },
  { path: 'college/journey', place: 'College portal', title: 'College: one alum’s journey (W&J sample)', replaces: 'new: Alumni › Members › one alum', Component: CollegeJourney },
  { path: 'college/new-grad', place: 'College portal', title: 'College: first five years and career paths (W&J sample)', replaces: 'new: candidate Home and Learn for recent grads', Component: CollegeNewGrad },
  { path: 'college/checkin-unlock', place: 'College portal', title: 'College check-in: what the answer unlocked (W&J sample)', replaces: 'new: /i/[slug]/checkin/[id] step three', Component: CheckInUnlock },
  { path: 'admin/skills-match', place: 'Admin', title: 'Admin: skills match and gaps in applications (sample data)', replaces: 'new: support/admin/jobs/skills-match', Component: AdminSkillsMatch },
  { path: 'admin/crm-today', place: 'Admin', title: 'Admin: CRM Today list (sample data)', replaces: 'support/admin/crm/home Needs you today, crm/todos, crm/queue, crm/queue/people', Component: CrmToday },
  { path: 'home/strategy/negotiation', place: 'Home', title: 'Search strategy step 5: interviews, offers and pay (the built form, sample answers)', replaces: 'the step 5 form with nine benefits questions; they moved to Know your worth', Component: StrategyNegotiationLive },
  { path: 'home/strategy/negotiation-empty', place: 'Home', title: 'Search strategy step 5, nothing answered yet (the built form)', replaces: 'the same form, empty', Component: StrategyNegotiationEmptyLive },
  { path: 'home/strategy', place: 'Home', title: 'Search strategy, simplified', replaces: '/dashboard/search-strategy (about twelve blocks down to three)', Component: SearchStrategySimple },
  { path: 'home/career-high-point', place: 'Home', title: 'Career high point line', replaces: 'nothing — one line inside the seniority field', Component: CareerHighPointPreview },
  { path: 'jobs/market/report', place: 'Jobs', title: 'Market reality report: the one-screen brief', replaces: '/dashboard/market-reality (12 pages down to one screen; the full report stays behind a button)', Component: MarketReportShort },
  { path: 'home/coach-offer-senior', place: 'Home', title: 'Today: a senior member, few roles, a coach offered with the reason', replaces: 'new: coach offers (Home note) and the market line (journey card)', Component: HomeSeniorCoachOffer },
  { path: 'home/coach-offer-networking', place: 'Home', title: 'Today: networking is where the search stalls, a coach offered', replaces: 'new: coach offers (Home note)', Component: HomeNetworkingCoachOffer },
  { path: 'home/coach-offer-pivot', place: 'Home', title: 'Today: widening to a new field, a shrinking market, a coach offered', replaces: 'new: coach offers (Home note)', Component: HomePivotCoachOffer },
  { path: 'home/stalled', place: 'Home', title: 'Today: week 4, no interviews, widen the search', replaces: 'new: time-driven personalization', Component: HomeStalled },
  { path: 'home/checkin', place: 'Home', title: 'The check-in in three tones', replaces: 'mood pop-up and Still searching dialog, merged', Component: CheckIn },
  { path: 'home/journey/entrepreneur', place: 'Home', title: 'Today: building something of my own', replaces: '/dashboard for ENTREPRENEUR', Component: HomeEntrepreneur },
  { path: 'home/journey/time-off', place: 'Home', title: 'Today: taking time off', replaces: '/dashboard for TIME_OFF', Component: HomeTimeOff },
  { path: 'home/journey/career-change', place: 'Home', title: 'Today: changing careers', replaces: '/dashboard for CAREER_CHANGE', Component: HomeCareerChange },
  { path: 'home/journey/fractional', place: 'Home', title: 'Today: fractional and independent work', replaces: '/dashboard for FRACTIONAL', Component: HomeFractional },
  { path: 'flows/tune-question', place: 'Flows', title: 'A question, with the payoff shown', replaces: 'every one-off question on profile, search strategy, and onboarding', Component: TuneQuestion },
  { path: 'flows/tune-done', place: 'Flows', title: 'The finish: what you just gained', replaces: 'new', Component: TuneDone },
  { path: 'flows/deep-dive', place: 'Flows', title: 'A long assessment as short rounds', replaces: 'How I Work Best (57 items), What I Need (24), Track Record (19)', Component: DeepDiveIntro },
  { path: 'flows/track-record-intro', place: 'Flows', title: 'Track record as short rounds: the start (the real component, sample answers)', replaces: '/dashboard/track-record (19 questions on one page)', Component: TrackRecordIntro },
  { path: 'flows/track-record-round', place: 'Flows', title: 'Track record as short rounds: a round, resumed at round 6 (the real component, sample answers)', replaces: '/dashboard/track-record', Component: TrackRecordRound },
  { path: 'flows/track-record-done', place: 'Flows', title: 'Track record as short rounds: the finish (the real component, sample answers)', replaces: '/dashboard/track-record', Component: TrackRecordDone },
  { path: 'flows/how-i-perform-round', place: 'Flows', title: 'How I perform as short rounds: a round, resumed at round 7 (the real component, sample answers)', replaces: '/dashboard/how-i-perform (40 statements in 5 pages)', Component: HowIPerformRound },
  { path: 'flows/how-i-perform-last', place: 'Flows', title: 'How I perform as short rounds: the last round, then the finish (the real component, sample answers)', replaces: '/dashboard/how-i-perform', Component: HowIPerformDone },
  { path: 'flows/receipt-home', place: 'Flows', title: 'Receipt: Home bundle (pace and tone)', replaces: 'new', Component: ReceiptHome },
  { path: 'flows/receipt-network', place: 'Flows', title: 'Receipt: Network bundle (who you want to reach)', replaces: 'new', Component: ReceiptNetwork },
  { path: 'moments/candidate-plus', place: 'Moments', title: 'You earned Candidate+', replaces: 'the unlock ladder and its locked rungs', Component: CandidatePlusUnlock },
  { path: 'moments/weekly-email', place: 'Moments', title: 'The weekly progress email', replaces: 'the "You just earned new badges" email', Component: WeeklyEmail },
  { path: 'moments/onboarding', place: 'Moments', title: 'Onboarding: which sounds like you', replaces: '/onboarding situation step', Component: OnboardingSituation },
  { path: 'moments/first-week', place: 'Moments', title: 'Your first week', replaces: 'first-week plan on Home', Component: FirstWeek },
  { path: 'moments/empty-jobs', place: 'Moments', title: 'Empty: no jobs yet', replaces: 'Find a job before it can match', Component: EmptyJobs },
  { path: 'moments/empty-network', place: 'Moments', title: 'Empty: no contacts yet', replaces: 'People you know with no contacts', Component: EmptyNetwork },
  { path: 'moments/empty-effort', place: 'Moments', title: 'Empty: first day', replaces: 'Effort and results on day one', Component: EmptyEffort },
  { path: 'money/runway', place: 'Finances and benefits', title: 'Your runway (laid off)', replaces: '/dashboard/benefits (financial bridge)', Component: MoneyRunway },
  { path: 'money/deadlines', place: 'Finances and benefits', title: 'Benefits and deadlines (laid off)', replaces: '/dashboard/benefits action plan, benefits-network', Component: MoneyDeadlines },
  { path: 'money/runway-entrepreneur', place: 'Finances and benefits', title: 'Your runway (building something of my own)', replaces: 'new', Component: MoneyEntrepreneur },
  { path: 'moments/money-first-visit', place: 'Moments', title: 'First time opening Finances and benefits: would you like help with money?', replaces: 'new (not asked in onboarding)', Component: OnboardingMoney },
  { path: 'network/circles/know-live', place: 'Network', title: 'People you know: the built list (sample data)', replaces: 'the code that ships, fed sample data', Component: ContactsLive },
  { path: 'network/circles/know-empty-live', place: 'Network', title: 'People you know: no contacts yet (sample data)', replaces: 'the code that ships, fed sample data', Component: ContactsEmptyLive },
  { path: 'network/circles/know-filters-live', place: 'Network', title: 'People you know: filters on (sample data)', replaces: 'the code that ships, fed sample data', Component: ContactsFiltersLive },
  { path: 'network/circles/know-detail-live', place: 'Network', title: 'A contact: write to them (sample data)', replaces: 'the code that ships, fed sample data', Component: ContactDetailLive },
  { path: 'account/membership/premium-short', place: 'Account', title: 'Premium waitlist: one headline, the form, three short lists (sample data)', replaces: '/dashboard/premium: the three icon cards, the separate waitlist card below them and the reassurance line (now in the header)', Component: PremiumShort },
  { path: 'account/profile/personal-short', place: 'Account', title: 'My personal information: three groups instead of ten cards (sample data)', replaces: '/dashboard/profile/personal: ten stacked cards; now About you, Your background and Pay, open only while something in them is unconfirmed', Component: PersonalShort },
  { path: 'network/circles/industry-short', place: 'Network', title: 'Industry and function, shortened: feed first, one filter, composer on a button (sample data)', replaces: 'the always-open composer above the feed, the page intro, the banners above the feed (now Needs you), the group strip and chips at the bottom (now one dropdown above the feed), and the Groups to join, Send encouragement and leaderboard blocks (proposed to move to Alumni and groups, the close circle and Effort and results)', Component: CommunityShort },
  { path: 'network/circles/industry-live', place: 'Network', title: 'Industry and function: the built feed (sample data)', replaces: 'the code that ships, fed sample data', Component: CommunityLive },
  { path: 'network/messages-live', place: 'Network', title: 'Messages: the built threads (sample data)', replaces: 'the code that ships, fed sample data', Component: MessagesLive },
  { path: 'network/circles/close-match-live', place: 'Network', title: 'Coach matching: preferences (sample data)', replaces: 'the code that ships, fed sample data', Component: CoachMatchLive },
  { path: 'network/circles/close-matches-live', place: 'Network', title: 'Coach matching: your matches (sample data)', replaces: 'the code that ships, fed sample data', Component: CoachMatchShortlistLive },
  { path: 'account/visibility-live', place: 'Account', title: 'Account and privacy: the built controls (sample data)', replaces: 'the code that ships, fed sample data', Component: PrivacyLive },
  { path: 'account/profile-live', place: 'Account', title: 'Profile: the built page (sample data)', replaces: 'the code that ships, fed sample data', Component: ProfileLive },
  { path: 'account/benefits-network-live', place: 'Account', title: 'Higher education benefits network: the built offers (sample data)', replaces: 'the code that ships, fed sample data', Component: BenefitsNetworkLive },
  { path: 'network/circles/partner-invite', place: 'Network', title: 'Invite your partner: how they join and what they see', replaces: '"Invite someone" as the only way to add a person (supporters)', Component: PartnerInvite },
  { path: 'network/circles/partner-people', place: 'Network', title: 'Your people: your partner at the top, supporters below', replaces: 'the single supporters list on Your people', Component: PartnerYourPeople },
  { path: 'network/circles/partner-move-ask', place: 'Network', title: 'Your move plan: asking for your last salary, in context, with a skip', replaces: 'new', Component: PartnerMovingAsk },
  { path: 'network/circles/partner-move-worth', place: 'Network', title: 'Your move plan: each salary in what it buys at home', replaces: 'new', Component: PartnerMovingWorth },
  { path: 'network/circles/partner-move', place: 'Network', title: 'Your move plan: places side by side, with what it costs to live there', replaces: 'new', Component: PartnerMoving },
  { path: 'network/role-feed', place: 'Network', title: 'Your CRO feed: this week, recruiters, and more for CROs (sample data)', replaces: 'the community lists on Industry and function, for a member whose title is a leadership role', Component: RoleFeed },
  { path: 'network/role-feed-quiet', place: 'Network', title: 'Your CRO feed: a quiet week (sample data)', replaces: 'same page, when nothing changed this week', Component: RoleFeedQuiet },
  { path: 'public/role-network', place: 'Public site', title: 'Role page: the one ask is joining the CRO network', replaces: 'the Market Reality Assessment box at the bottom of a role page', Component: RoleNetworkAsk },
  { path: 'public/function-network', place: 'Public site', title: 'Function page: the one ask is joining the Sales network', replaces: 'the Market Reality Assessment box at the bottom of a function page', Component: FunctionNetworkAsk },
  { path: 'public/industry-network', place: 'Public site', title: 'Industry page: the one ask is joining the Health care network', replaces: 'the Market Reality Assessment box at the bottom of an industry page', Component: IndustryNetworkAsk },
  { path: 'public/nav', place: 'Public site', title: 'Public header (4 menus) and footer columns', replaces: 'the nine-link top bar in PublicSiteChrome.tsx and the Browse NextChapter text wall', Component: PublicNavPreview },
  { path: 'portals/live/coach-home', place: 'Portals', title: 'Portal Home from the shared parts: coach (sample data)', replaces: 'check for the rebuilt portal Homes', Component: PortalLiveCoachHome },
  { path: 'portals/live/recruiter', place: 'Portals', title: 'Portal look on the live frame: recruiter nav around an old-style page (sample data)', replaces: 'check for the live portal layouts', Component: PortalLiveRecruiter },
  { path: 'portals/live/workforce', place: 'Portals', title: 'Portal look on the live frame: workforce rail around an old-style page (sample data)', replaces: 'check for the live portal layouts', Component: PortalLiveWorkforce },
  { path: 'portals/look/employer', place: 'Portals', title: 'Portal look: employer Home (sample data)', replaces: 'the grey partner look (theme-partner) on the employer portal', Component: PortalLookEmployer },
  { path: 'portals/look/higher-education', place: 'Portals', title: 'Portal look: higher education Home (sample data)', replaces: 'the grey partner look on the higher education portal', Component: PortalLookHigherEd },
  { path: 'portals/look/workforce', place: 'Portals', title: 'Portal look: workforce Home (sample data)', replaces: 'the grey partner look on the workforce portal', Component: PortalLookWorkforce },
  { path: 'portals/look/recruiter', place: 'Portals', title: 'Portal look: recruiter Home (sample data)', replaces: 'the grey partner look on the recruiter portal', Component: PortalLookRecruiter },
  { path: 'portals/look/coach', place: 'Portals', title: 'Portal look: coach Home (sample data)', replaces: 'the grey partner look on the coach portal', Component: PortalLookCoach },
  { path: 'portals/headers', place: 'Portals', title: 'Portal top bars: employer, higher education, workforce, recruiter, coach', replaces: 'the one navy top bar on every non-candidate portal (PartnerTopBar)', Component: PortalHeaders },
  { path: 'jobs/simple', place: 'Jobs', title: 'Find a job, simplified: one next move, then the jobs', replaces: '/dashboard/find-my-job (Jobs view)', Component: FindSimple },
  { path: 'jobs/looking-for', place: 'Jobs', title: 'Find a job: full-time or fractional choice', replaces: '/dashboard/find-my-job (Jobs view)', Component: FindLookingFor },
  { path: 'workforce/employer-plan', place: 'Workforce portal', title: 'Employer view › Your plan (Free, member rate 20%)', replaces: 'new tab; adds Your plan, removes nothing', Component: EmployerPlanPreview },
  { path: 'workforce/talent-demand', place: 'Workforce portal', title: 'Employer view › Shared profiles on Free: the region\'s demand instead of “Fewer than 10”', replaces: 'the “Fewer than 10 people match your open jobs” line; adds nothing', Component: TalentDemandPreview },
  { path: 'workforce/applicants', place: 'Workforce portal', title: 'Employer view › Applicants (sample people)', replaces: 'new tab; adds Applicants, removes nothing', Component: ApplicantTrackerPreview },
  { path: 'workforce/org-employer-plans', place: 'Workforce portal', title: 'Talent Hub › Employer plans (sample companies)', replaces: 'new tab; adds Employer plans, removes nothing', Component: OrgEmployerPlansPreview },
  { path: 'workforce/talent-search', place: 'Workforce portal', title: 'Employer view › Talent search (Hiring, sample people)', replaces: 'new tab; adds Talent search, removes nothing', Component: TalentSearchPreview },
  { path: 'workforce/careers-setup', place: 'Workforce portal', title: 'Employer view › Careers page and job system (Hiring)', replaces: 'new tab; adds Careers page, removes nothing', Component: CareersSetupPreview },
  { path: 'workforce/careers-page', place: 'Public pages', title: 'A member company careers page on the organization site (sample)', replaces: 'new page', Component: CareersPublicPreview },
  { path: 'workforce/pay-and-new-hires', place: 'Workforce portal', title: 'Employer view › Pay and new hires (Hiring, sample)', replaces: 'new tab; adds Pay and new hires, removes nothing', Component: MarketPreview },
  { path: 'workforce/colleagues', place: 'Workforce portal', title: 'Employer view › Colleagues and sites (Hiring, sample)', replaces: 'new tab; adds Colleagues and sites, removes nothing', Component: TeamPreview },
  { path: 'get-noticed/home', place: 'Home', title: 'Get noticed: "Did you apply?" box with Share profile, profile opened, follow-up note', replaces: 'adds lines inside the existing Did you apply? box; no new card. The "Logged in My jobs" confirmation shrinks to one line when an offer shows', Component: HomeNoticedPreview },
  { path: 'get-noticed/apply-check', place: 'Jobs', title: 'Get noticed: "Did you apply?" opened from the weekly email', replaces: 'new page (one headline, one primary action); removes nothing', Component: ApplyCheckPreview },
  { path: 'get-noticed/apply-check-offer', place: 'Jobs', title: 'Get noticed: after Yes, Share profile with the employer', replaces: 'new page state', Component: ApplyCheckOfferPreview },
  { path: 'get-noticed/dossier', place: 'Workforce portal', title: 'Get noticed: the employer opens a shared Dossier (signed link)', replaces: 'new page', Component: FlaggedDossierPreview },
  { path: 'get-noticed/applicants', place: 'Workforce portal', title: 'Get noticed: Employer view › Applicants with flagged people and the setting', replaces: 'adds a collapsed-webhook section under the tracker; removes nothing', Component: EmployerApplicantsNoticedPreview },
  { path: 'get-noticed/org-webhooks', place: 'Workforce portal', title: 'Get noticed: Admin › Layoff data feed › Webhooks with event types', replaces: 'the layoff-only webhook form', Component: OrgWebhooksPreview },
  { path: 'get-noticed/email-candidate', place: 'Email', title: 'Get noticed: Tuesday Market Update lines', replaces: 'adds up to three lines to the existing email', Component: CandidateWeeklyNoticedPreview },
  { path: 'workforce/member-value-email', place: 'Email', title: 'Member value report: the January employer email section (sample member)', replaces: 'adds a section to the existing employer email once a quarter; no new email', Component: MemberValueEmailPreview },
  { path: 'workforce/member-value-portal', place: 'Workforce portal', title: 'Talent Hub › Member value report (sample)', replaces: 'new tab under Employers; removes nothing', Component: MemberValuePortalPreview },
  { path: 'get-noticed/email-employer', place: 'Email', title: 'Get noticed: Tuesday employer email with flagged applicants', replaces: 'adds a section to the existing email', Component: EmployerWeeklyNoticedPreview },
  { path: 'workforce/member-directory', place: 'Public pages', title: 'Organization member directory (sample members)', replaces: 'new page', Component: MemberDirectoryPreview },
  { path: 'workforce/peer-compare', place: 'Workforce portal', title: 'Talent Hub › Compare with peers (sample metro figures)', replaces: 'new tab; adds a Market tab, removes nothing', Component: WorkforcePeerCompare },
  { path: 'admin/board-bids-live', place: 'Admin', title: 'CRM funding: workforce board bids (live rows)', replaces: 'new', Component: BoardBidsLive as unknown as ComponentType },
  { path: 'admin/competitor-wins-live', place: 'Admin', title: 'CRM funding: competitor federal wins (live rows)', replaces: 'new', Component: CompetitorWinsLive as unknown as ComponentType },
  { path: 'onboarding/light-account-ready', place: 'Onboarding', title: 'Light account: "Your account is ready" (from an email)', replaces: 'new', Component: LightAccountReady },
  { path: 'onboarding/light-saved-jobs', place: 'Onboarding', title: 'Light account: saved jobs and the one next step', replaces: 'new', Component: LightSavedJobs },
  { path: 'account/money', place: 'Account', title: 'Money help (off state)', replaces: 'new', Component: AccountMoney },
]

export const mockupFor = (path: string) => MOCKUPS.find((m) => m.path === path)
