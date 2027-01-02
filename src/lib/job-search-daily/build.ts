import { getJourney } from '@/lib/journey/journey'
import { commitCoachShown, loadCoach } from '@/lib/weekly-coach/load'
import 'server-only'
import { profileNudges } from '@/lib/profile/touchpoints'
import type { CandidateProfile } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { boardJobCardTexts } from '@/lib/jobs/job-card-server'
import { loadProvenSkills } from '@/lib/skills/track-record-skills-server'
import { metaLineText } from '@/lib/jobs/job-card'
import { loadBoardShortlist } from '@/lib/jobs/board-shortlist'
import { whatChangedLines } from '@/lib/personalization/smarter'
import { emailSafeJobs, midLevelInEmails } from '@/lib/jobs/mid-level'
import { fitsMemberLevel } from '@/lib/jobs/email-level-fit'
import { earlyCareerInEmails } from '@/lib/jobs/career-stage'
import { isFresh } from '@/lib/jobs/competition'
import { getLikelyOpeningsForCandidate } from '@/lib/likely-openings'
import { normalizeOrgName, orgNamesMatch } from '@/lib/text/org-name-match'
import {
  getCurrentWeekSprint,
  getCandidateWeekNumber,
  getMondayOfWeek,
  type CommittedAction,
} from '@/lib/weekly/sprint'
import { isProfileChecklistActionType } from '@/lib/weekly/profile-checklist-types'
import { computeWeeklyEngines } from '@/lib/scoring/dossier-competencies'
import { isDossierUnlocked } from '@/lib/scoring/dossier-unlock'
import { boardListingFitBucketFor, emailFitScoringVersion } from '@/lib/jobs/email-fit-scoring'
import { digestClickUrl } from '@/lib/email/digest-click-url'
import { skillTerms } from '@/lib/profile/skill-matrix'
import { aiSkillItem, memberAiSkillIds } from '@/lib/skills/ai-skills'
import { aiMarketLine, suggestedAiItems } from '@/lib/skills/ai-skill-market'
import { getUnifiedFollowUps } from '@/lib/dashboard/unified-follow-ups'
import { CHECKIN_BUCKETS, CHECKIN_BUCKET_LABEL, checkInUrl, checkInWeekKey } from '@/lib/activity-log/weekly-checkin'
import type { LogKind } from '@/lib/activity-log/progress'
import { URGENT_LEAD } from '@/lib/job-search-daily/urgent'
import {
  UNLOCK_NUDGES,
  UNLOCK_REPEAT_DAYS,
  ACTION_BUTTONS,
  QUOTES,
  QUOTE_REPEAT_DAYS,
  seededRandom,
  type RotationContext,
  type Quote,
} from './rotations'

// Job Search Daily — one short email a day, built from things that are
// actually new for this candidate since the last one. Every item shown is
// logged in JobSearchDailyItem and never shown again, which is the whole
// anti-repetition mechanism; sections with nothing new are dropped rather
// than padded. No LLM call anywhere in here (founder decision, 2026-10-07).

const DAY_MS = 24 * 60 * 60 * 1000
/** How long the email waits for its optional profile nudge once everything else is built. */
const NUDGE_WAIT_MS = 5_000
const MAX_TODOS = 3
const MAX_JOBS = 3
const JOB_LOOKBACK_DAYS = 7 // first send, or a candidate returning after a gap
const ARTICLE_LOOKBACK_DAYS = 21
const COMPANY_MOVE_MIN_DELTA = 3 // open roles up by at least this many over 4 weeks…
const COMPANY_MOVE_MIN_SHARE = 0.15 // …and by at least this share, so a small swing at a giant isn't "news"
const MAX_STALE_SHOWN = 3
const MAX_PRIORITIES = 3
const MAX_APPS_SHOWN = 3
const APPLICATION_MAX_AGE_DAYS = 30 // past this, "follow up" is stale — it's a close-out, not a nudge
const INTERVIEW_SOON_DAYS = 7
const DISPLAY_TZ = 'America/New_York'

export interface DailyTodo {
  text: string
  points: number
}

export interface DailyItem {
  key: string // JobSearchDailyItem.itemKey
  title: string
  detail: string | null
  href: string | null
  /** Job items only: the board card's verdict ("Strong fit") and why line ("Fits you: … — Gap: …"), job-card.ts. */
  verdict?: string
  why?: string | null
}

// One line in "Top 3 today": the clock first (why now), then the action.
export interface DailyPriority {
  key: string
  lead: string
  text: string
  href: string
}

export type ScoreStatus = 'locked' | 'onTrack' | 'behind' | 'atRisk'

export interface JobSearchDailyContent {
  firstName: string | null
  streak: number // consecutive check-in days
  dayNumber: number | null
  score: { earned: number; target: number; status: ScoreStatus } | null
  priorities: DailyPriority[] // top few things to do today, ranked by urgency; also removed from the lists below
  todos: DailyTodo[]
  applications: DailyItem[] // recent applications application waiting on a reply — tasks, so never deduped
  applicationsMoreCount: number
  staleApplicationCount: number // applied 30+ days ago, no word: close out, don't chase
  networking: DailyItem[] // replies owed, starred people due a note, a contact at a hiring company, a few stale contacts
  networkingMoreCount: number // stale contacts beyond the few shown
  // `fresh`: posted in the last 72 hours — the email leads with these.
  jobs: { items: DailyItem[]; fresh: DailyItem[] }
  companyMoves: DailyItem[]
  // SEC-filing signals of a senior role about to open (not posted yet).
  likelyOpenings: DailyItem[]
  reconnect: DailyItem | null
  article: DailyItem | null
  unlock: DailyItem | null
  // One nudge from their profile (strengths, market, what to leave behind), at most once a week each.
  fromProfile: DailyItem | null
  action: { label: string; href: string }
  quote: Quote | null
  freshCount: number // new items (jobs, company moves, contact, article) — 0 means nothing new today
  // "What changed for you" (personalization/smarter.ts whatChangedLines): at most three lines; empty = left out.
  whatChanged: string[]
  // The member's strict match count today (board-shortlist.ts marketSize), kept after a send for next week's trend.
  matchCount: number | null
  // The weekly check-in (activity-log/weekly-checkin.ts): in the first send each week only.
  checkIn: WeeklyCheckIn | null
  // The weekly coach's one fix (weekly-coach/): in one send a week, and not once they did it. Null: left out.
  coachFix: { key: string; headline: string; why: string; next: string; href: string } | null
}

export interface WeeklyCheckIn {
  key: string // JobSearchDailyItem.itemKey: 'checkin:<monday>'
  rows: { kind: LogKind; label: string; taps: { label: string; href: string }[] }[]
}

type Candidate = CandidateProfile

/** `onStep` names the part being built, so a member who runs past the cron's per-member cap is reported with where it stalled. */
export async function buildJobSearchDaily(candidate: Candidate, now = new Date(), onStep: (step: string) => void = () => {}): Promise<JobSearchDailyContent> {
  onStep('reading the member\'s history')
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  // ?src= lets PostHog pageviews attribute clicks back to this email.
  const jobsUrl = `${appUrl}/dashboard/find-my-job?src=job_search_daily`
  const networkUrl = `${appUrl}/dashboard/network?src=job_search_daily`

  const [shown, lastSend, contacts, appliedCompanies, watchlist, weekNumber] = await Promise.all([
    prisma.jobSearchDailyItem.findMany({
      where: { candidateId: candidate.id },
      select: { itemKey: true, shownAt: true },
    }),
    prisma.candidateEmailSendLog.findFirst({
      where: { candidateId: candidate.id, emailKey: 'JOB_SEARCH_DAILY' },
      orderBy: { sentAt: 'desc' },
      select: { sentAt: true },
    }),
    prisma.supportNetworkContact.findMany({
      where: {
        candidateId: candidate.id,
        removedAt: null,
        OR: [{ company: { not: null } }, { inferredCompany: { not: null } }],
      },
      select: {
        id: true,
        name: true,
        company: true,
        inferredCompany: true,
        isPriority: true,
        warmth: true,
      },
    }),
    prisma.jobPosting.findMany({
      where: { candidateId: candidate.id, companyName: { not: null } },
      select: { companyName: true },
    }),
    prisma.companyWatchlistEntry.findMany({
      where: { candidateId: candidate.id },
      select: { companyName: true },
    }),
    getCandidateWeekNumber(candidate.id, getMondayOfWeek(now)),
  ])

  const shownKeys = new Set(shown.map((s) => s.itemKey))

  // The reads below depend only on the member and the batch above, so they all start now and run side by side; each is awaited
  // where it is used, and onStep names the one the build is waiting on. One after another they made a member take 10-20 s
  // (2026-11-30: 35 members filled the run's 300 s). `started` marks a rejection as handled until its await, which still throws.
  const started = <T,>(p: Promise<T>): Promise<T> => {
    p.catch(() => {})
    return p
  }
  const weeklyP = started(Promise.all([
    getCurrentWeekSprint(candidate.id),
    computeWeeklyEngines(candidate.id, weekNumber, candidate.privacyTier, candidate.confidentialSearchMode),
  ]))
  const likelyP = started(getLikelyOpeningsForCandidate(candidate, { limit: 10 }))
  const articleP = started(prisma.researchLibraryItem.findFirst({
    where: {
      newsPublishedAt: {
        gte: new Date(now.getTime() - ARTICLE_LOOKBACK_DAYS * DAY_MS),
      },
      digestAudiences: { has: 'CANDIDATE' },
      // NextChapter's own report editions (and their correction notices)
      // live on the News page, but they aren't candidate reading.
      OR: [{ newsKind: null }, { newsKind: { not: 'report' } }],
      // Layoff stories are demotivating in a morning email (founder call).
      NOT: [
        { newsTitle: { contains: 'laid off', mode: 'insensitive' } },
        { newsTitle: { contains: 'layoff', mode: 'insensitive' } },
        { title: { contains: 'laid off', mode: 'insensitive' } },
        { title: { contains: 'layoff', mode: 'insensitive' } },
      ],
      id: {
        notIn: [...shownKeys].filter((k) => k.startsWith('article:')).map((k) => k.slice('article:'.length)),
      },
    },
    orderBy: { newsPublishedAt: 'desc' },
    select: {
      id: true,
      newsTitle: true,
      title: true,
      newsBlurb: true,
      newsSource: true,
    },
  }))
  const followUpsP = started(getUnifiedFollowUps(candidate.id, 50, {
    applicationMaxAgeDays: APPLICATION_MAX_AGE_DAYS,
  }))
  const staleP = started(prisma.jobPosting.count({
    where: {
      candidateId: candidate.id,
      appliedAt: {
        not: null,
        lt: new Date(now.getTime() - APPLICATION_MAX_AGE_DAYS * DAY_MS),
      },
      declinedAt: null,
      interviewCompleteAt: null,
    },
  }))
  const nudgeP = started(profileNudges(candidate.id, { market: true }).catch(() => []))
  const jobsSince = lastSend ? lastSend.sentAt : new Date(now.getTime() - JOB_LOOKBACK_DAYS * DAY_MS)
  // An email: stays on the pre-v2 fit scoring until FIT_SCORING_V2_FOR_EMAILS is on.
  const fitScoring = emailFitScoringVersion()
  const dossierP = started(isDossierUnlocked(candidate.id))
  // New jobs ranked by fit first (board-shortlist.ts): one import can add
  // tens of thousands at once, so "the newest 500" would be an arbitrary
  // slice rather than the ones that fit.
  const picksP = started(
    dossierP.then((dossier) => loadDailyJobPicks(candidate, { isCandidatePlus: dossier.unlocked, since: jobsSince, fitScoring, shownKeys, now }))
  )
  const whatChangedP = started(
    picksP.then(({ shortlist }) => loadWhatChanged(candidate.id, shortlist.breadth.marketSize, lastSend?.sentAt ?? new Date(now.getTime() - DAY_MS), now))
  )
  const coachP = started(
    candidate.journey && !getJourney(candidate.journey).searching
      ? Promise.resolve(null)
      : loadCoach(candidate.id).catch((error) => { console.error('Job Search Daily: weekly coach unavailable:', error); return null })
  )
  const connectedP = started(
    Promise.all([
      prisma.emailConnection.count({ where: { candidateId: candidate.id, disconnectedAt: null } }),
      prisma.calendarConnection.count({ where: { candidateId: candidate.id, disconnectedAt: null } }),
    ])
  )
  // "Tracking" = Company Tracker watchlist plus anywhere they've applied.
  const trackedNames = dedupeOrgNames([
    ...watchlist.map((w) => w.companyName),
    ...appliedCompanies.map((j) => j.companyName!),
  ])
  const weekStart = getMondayOfWeek(now)
  const signalsP = started(trackedNames.length > 0 ? loadTrackedCompanySignals(trackedNames, weekStart) : Promise.resolve([]))
  const contactsAt = (companyName: string) =>
    contacts.filter(
      (c) =>
        (c.company && orgNamesMatch(c.company, companyName)) ||
        (c.inferredCompany && orgNamesMatch(c.inferredCompany, companyName))
    )
  const knowLine = (companyName: string) => {
    const n = contactsAt(companyName).length
    return n === 0 ? null : `you know ${n}`
  }

  // ── Score + today's 3 ─────────────────────────────────────────────────
  onStep('weekly score')
  const [sprint, engines] = await weeklyP
  const actions = sprint ? ((sprint.committedActions as unknown as CommittedAction[]) ?? []) : []
  const todos: DailyTodo[] = actions
    .filter((a) => !a.completed && !a.isGoalBonus && !isProfileChecklistActionType(a.actionType))
    .sort((a, b) => b.points - a.points)
    .slice(0, MAX_TODOS)
    .map((a) => ({ text: a.text, points: a.points }))
  const score = sprint
    ? {
        earned: engines.weeklyPoints,
        target: engines.weeklyPointsTarget,
        status: scoreStatus(engines.weeklyPoints, engines.weeklyPointsTarget, now),
      }
    : null

  // ── New roles that fit ───────────────────────────────────────────────
  onStep('ranking jobs')
  const dossier = await dossierP
  const { shortlist, fitting, freshJobs, olderJobs } = await picksP
  onStep('what changed')
  const whatChanged = await whatChangedP
  // Each job reads as it does on the board card (job-card.ts): verdict, why line, meta line.
  const cards = boardJobCardTexts({
    candidate,
    provenSkills: await loadProvenSkills(candidate.id),
    shortlist,
    postings: [...freshJobs, ...olderJobs],
    fitBucketFor: (p) => boardListingFitBucketFor(fitScoring, candidate, p),
    now,
  })
  const toJobItem = (p: (typeof freshJobs)[number]): DailyItem => {
    const card = cards.get(p.id)!
    return {
      key: `job:${p.id}`,
      title: p.title,
      detail: [p.companyName, metaLineText(card), knowLine(p.companyName)].filter(Boolean).join(' · '),
      href: jobsUrl,
      verdict: card.verdictLabel,
      why: card.whyLine || null,
    }
  }
  const freshJobItems = freshJobs.map(toJobItem)
  const jobItems: DailyItem[] = olderJobs.map(toJobItem)

  // ── Likely openings (SEC filings and news), not posted yet ─────────────────────
  // Only ones tied to the member (a watched or applied company, or their
  // function), never the same filing twice.
  onStep('likely openings')
  const likelyOpenings: DailyItem[] = (await likelyP)
    .filter((o) => o.reason && !shownKeys.has(`lo:${o.id}`))
    .slice(0, 2)
    .map((o) => ({
      key: `lo:${o.id}`,
      title: `${o.companyName}: ${o.summary}`,
      detail: [o.reason, `${o.source === 'news' ? 'from a news report' : 'from an SEC filing'} — reach out before it is posted`].filter(Boolean).join(' · '),
      href: o.filingUrl,
    }))

  // ── Moves at the companies you're tracking ────────────────────────────
  onStep('company moves')
  const companyMoves: DailyItem[] = []
  if (trackedNames.length > 0) {
    const signals = await signalsP
    for (const name of trackedNames) {
      const signal = signals.find((s) => orgNamesMatch(s.company.name, name))
      const key = signal ? `co:${signal.company.id}:${weekStart.toISOString().slice(0, 10)}` : null
      if (!signal || !key || shownKeys.has(key)) continue
      const before = signal.openRolesTotal - signal.rolesDelta4wk
      // Only growth — a company pulling back isn't a reason to act today.
      if (
        signal.rolesDelta4wk < COMPANY_MOVE_MIN_DELTA ||
        signal.rolesDelta4wk < Math.max(before, 1) * COMPANY_MOVE_MIN_SHARE
      )
        continue
      // The Company record's name, not however the candidate typed it.
      const display = signal.company.name
      companyMoves.push({
        key,
        title: `${display} is hiring more`,
        detail: [`${before} → ${signal.openRolesTotal} open roles`, knowLine(display)].filter(Boolean).join(' · '),
        href: jobsUrl,
      })
    }
  }

  // ── Someone in your network at a company that's hiring ────────────────
  // Only companies with an open role this candidate fits, or a tracked
  // company whose hiring is going up — so the nudge always comes with a
  // reason to reach out, never a random name.
  const growingTracked = companyMoves
    .filter((m) => m.title.endsWith('is hiring more'))
    .map((m) => m.title.replace(/ is hiring more$/, ''))
  const hiringCompanies = dedupeOrgNames([...fitting.map((p) => p.companyName), ...growingTracked])
  const fitCompanies = new Set(fitting.map((p) => p.companyName))
  let reconnect: DailyItem | null = null
  for (const company of hiringCompanies) {
    const candidates = contactsAt(company)
      .filter((c) => !shownKeys.has(`contact:${c.id}`))
      .sort((a, b) => Number(b.isPriority) - Number(a.isPriority) || warmthRank(b.warmth) - warmthRank(a.warmth))
    if (candidates[0]) {
      reconnect = {
        key: `contact:${candidates[0].id}`,
        title: `${candidates[0].name}, ${company}`,
        detail: fitCompanies.has(company) ? 'just posted a role that fits you' : 'hiring more right now',
        href: networkUrl,
      }
      break
    }
  }

  // ── Worth 3 minutes ────────────────────────────────────────────────────
  // Published News only: the research inbox is mostly unreviewed, and an
  // email that's meant to be no-fluff can't feature an unvetted article.
  const articleRow = await articleP
  const article: DailyItem | null =
    articleRow && (articleRow.newsTitle ?? articleRow.title)
      ? {
          key: `article:${articleRow.id}`,
          title: (articleRow.newsTitle ?? articleRow.title)!,
          detail: articleRow.newsSource ?? null,
          href: digestClickUrl('candidate', candidate.id, articleRow.id),
        }
      : null

  // ── Follow-ups and starred people ─────────────────────────────────────
  const withSrc = (href: string) =>
    href.startsWith('http') ? href : `${appUrl}${href}${href.includes('?') ? '&' : '?'}src=job_search_daily`
  onStep('follow-ups')
  const followUpRows = await followUpsP
  const toItem = (f: (typeof followUpRows)[number], detail: string | null): DailyItem => ({
    key: `fu:${f.kind}:${f.id}`,
    title: f.title,
    detail,
    href: withSrc(f.href),
  })
  const applications = followUpRows
    .filter((f) => f.kind === 'unanswered-application')
    .map((f) => {
      // subtitle is "<company> — applied <date>, no word yet"
      const company = f.subtitle.split(' — applied ')[0]
      const applied = f.date
        ? `applied ${f.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
        : null
      // Untitled applications read better as the company name.
      return toItem(
        { ...f, title: f.title === 'Application' ? company : f.title },
        f.title === 'Application' ? applied : [company, applied].filter(Boolean).join(', ')
      )
    })
  // Follow-up dates the member set on a job in My jobs (JobTrackerNote, src/lib/jobs/tracker.ts): due today
  // or overdue, not yet marked sent. They lead the applications list; an unanswered application for the same
  // job is dropped so it is not asked twice. Best-effort: no table yet means none.
  const endOfToday = new Date(now)
  endOfToday.setUTCHours(23, 59, 59, 999)
  const trackerDue = await prisma.jobTrackerNote
    .findMany({
      where: { candidateId: candidate.id, followUpDoneAt: null, followUpAt: { not: null, lte: endOfToday } },
      orderBy: { followUpAt: 'asc' },
      select: { id: true, title: true, companyName: true, followUpAt: true },
      take: 5,
    })
    .catch(() => [])
  const trackerFollowUps: DailyItem[] = trackerDue.map((n) => ({
    key: `fu:tracker:${n.id}`,
    title: n.title,
    detail: [n.companyName, `you set ${n.followUpAt!.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`].filter(Boolean).join(', '),
    href: `${appUrl}/dashboard/find-my-job?tab=my_jobs&src=job_search_daily`,
  }))
  const trackerCompanies = new Set(trackerDue.map((n) => (n.companyName ?? '').toLowerCase()).filter(Boolean))
  applications.splice(0, applications.length, ...trackerFollowUps, ...applications.filter((a) => !trackerCompanies.has((a.detail ?? '').split(',')[0].trim().toLowerCase()) && !trackerCompanies.has(a.title.toLowerCase())))
  const repliesOwed = followUpRows.filter((f) => f.kind === 'needs-follow-up').map((f) => toItem(f, f.subtitle))
  const starred = followUpRows
    .filter((f) => f.kind === 'starred-contact')
    .map((f) =>
      toItem(
        { ...f, title: `★ ${f.title}` },
        f.subtitle.replace(/^Starred — /, '').replace(/^Starred contact$/, '') || null
      )
    )
  // Synced contacts include automated senders ("LinkedIn Job Alerts") —
  // never tell someone to reconnect with a mailing list.
  const stale = followUpRows
    .filter((f) => f.kind === 'stale-contact' && !/\b(alerts?|no-?reply|notifications?|newsletter)\b/i.test(f.title))
    .map((f) => toItem(f, f.subtitle.replace(/^Haven't connected in a while( — )?/, '') || null))
  const networking = [...repliesOwed, ...starred, ...(reconnect ? [reconnect] : []), ...stale.slice(0, MAX_STALE_SHOWN)]
  const networkingMoreCount = Math.max(0, stale.length - MAX_STALE_SHOWN)

  const todayStart = new Date(now)
  todayStart.setUTCHours(0, 0, 0, 0)
  const [emailConnections, calendarConnections] = await connectedP
  const gmailConnected = emailConnections > 0
  const calendarConnected = calendarConnections > 0

  // ── Interviews: tie the generic to-dos to something real ──────────────
  // Only interviews for a job the candidate told us about (they marked "I got
  // an interview"), never a calendar guess — a school or press "interview" on
  // the calendar must not trigger prep. A booked time wins over an invite
  // with no time yet.
  const upcomingInterview = pickUpcomingInterview(followUpRows, now)
  const interviewCompany = upcomingInterview ? (upcomingInterview.title.split(' at ')[1] ?? null) : null
  const interviewWhen = upcomingInterview?.scheduledTime ? relativeDay(upcomingInterview.scheduledTime, now) : null
  const todosForToday: DailyTodo[] =
    upcomingInterview && interviewWhen
      ? todos.map((t) =>
          /mock interview/i.test(t.text)
            ? {
                ...t,
                text: `${t.text} before your ${interviewCompany ?? 'next'} interview ${interviewWhen}`,
              }
            : t
        )
      : todos

  // ── Top 3 today ───────────────────────────────────────────────────────
  // Ranked by how much waiting costs: a booked interview, then a person
  // waiting on a reply, then a thank-you window, then a warm door that just
  // opened, then an application going cold, then the highest-value to-do.
  const topHref = (href: string) => href.replace('src=job_search_daily', 'src=job_search_daily_top3')
  const daysSince = (d: Date | null) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY_MS)) : null)
  const candidatesForTop: DailyPriority[] = []
  if (upcomingInterview) {
    candidatesForTop.push({
      key: `fu:${upcomingInterview.kind}:${upcomingInterview.id}`,
      lead: interviewWhen ? `${capitalize(interviewWhen)}:` : 'Interview coming up:',
      text: `Prep for your ${upcomingInterview.title} interview`,
      href: topHref(withSrc(upcomingInterview.href)),
    })
  }
  for (const f of followUpRows) {
    if (!isTopFollowUp(f, appliedCompanies)) continue
    const age = daysSince(f.date)
    if (f.needsKind === 'meeting') {
      candidatesForTop.push({
        key: `fu:${f.kind}:${f.id}`,
        lead: age !== null && age >= 2 ? 'Overdue:' : 'Today:',
        text: `Send ${f.title} a thank-you: ${f.subtitle.replace(/^Follow up after /, '')}`,
        href: topHref(withSrc(f.href)),
      })
    } else {
      candidatesForTop.push({
        key: `fu:${f.kind}:${f.id}`,
        lead: age !== null && age >= 4 ? `Waiting ${age} days:` : 'Reply today:',
        text: `${f.title} is waiting on you. ${f.subtitle.replace(/^Reply to /, '')}`,
        href: topHref(withSrc(f.href)),
      })
    }
  }
  if (reconnect) {
    candidatesForTop.push({
      key: reconnect.key,
      lead: 'Door just opened:',
      text: `Message ${reconnect.title}, ${reconnect.detail ?? 'a role there just opened'}`,
      href: topHref(withSrc(networkUrl)),
    })
  }
  for (const a of applications) {
    candidatesForTop.push({
      key: a.key,
      lead: a.key.startsWith('fu:tracker:') ? 'Follow-up due:' : 'Going cold:',
      text: `Follow up on ${a.title}${a.detail ? ` (${a.detail})` : ''}`,
      href: topHref(a.href ?? jobsUrl),
    })
  }
  // Standing actions. The daily check-in (still searching, how you're feeling)
  // and connecting Gmail/Calendar are never urgent, so they rank below
  // anything someone is waiting on — but for a candidate who hasn't connected,
  // the urgent items don't exist yet, and this is the first step that makes
  // every other piece of advice better.
  if (!(candidate.lastCheckInAt && candidate.lastCheckInAt >= todayStart)) {
    candidatesForTop.push({
      key: 'check-in',
      lead: '1 minute:',
      text: 'Check in: are you still searching, and how are you feeling about it?',
      href: topHref(withSrc('/dashboard')),
    })
  }
  if (!gmailConnected || !calendarConnected) {
    const what = !gmailConnected && !calendarConnected ? 'Gmail and Calendar' : !gmailConnected ? 'Gmail' : 'Calendar'
    candidatesForTop.push({
      key: 'connect',
      lead: '2 minutes:',
      text: `Connect ${what} so we can give you better job application, networking, learning and fractional job advice`,
      href: topHref(withSrc('/dashboard/network')),
    })
  }
  if (todosForToday[0]) {
    candidatesForTop.push({
      key: 'todo:0',
      lead: `+${todosForToday[0].points} pts:`,
      text: todosForToday[0].text,
      href: topHref(withSrc('/dashboard')),
    })
  }
  const priorities = candidatesForTop.slice(0, MAX_PRIORITIES)
  const inPriorities = new Set(priorities.map((p) => p.key))
  // Nothing appears twice: what's in Top 3 leaves the lists below it.
  const applicationsListed = applications.filter((a) => !inPriorities.has(a.key))
  const applicationsShown = applicationsListed.slice(0, MAX_APPS_SHOWN)
  const networkingListed = networking.filter((n) => !inPriorities.has(n.key))
  const todosListed = todosForToday.filter((_, i) => !(i === 0 && inPriorities.has('todo:0')))
  const staleApplicationCount = await staleP

  // ── Rotations: unlock nudge, action button, quote ─────────────────────
  const recentlyShown = (prefix: string, days: number) => {
    const cutoff = now.getTime() - days * DAY_MS
    return new Set(
      shown
        .filter((s) => s.itemKey.startsWith(prefix) && s.shownAt.getTime() >= cutoff)
        .map((s) => s.itemKey.slice(prefix.length))
    )
  }
  const myAi = memberAiSkillIds(skillTerms(candidate))
  const aiGapId = suggestedAiItems(candidate.primaryFunction, [], 3).find((id) => !myAi.has(id)) ?? null
  const ctx: RotationContext = {
    skillsAssessmentDone: !!candidate.skillsAssessmentCompletedAt,
    dossierUnlocked: dossier.unlocked,
    referencesMet: dossier.referencesMet,
    gmailConnected,
    calendarConnected,
    recruiterDatabaseOptIn: candidate.recruiterDatabaseOptIn,
    trackedCompanyCount: watchlist.length,
    checkedInToday: !!candidate.lastCheckInAt && candidate.lastCheckInAt >= todayStart,
    hasOpenTodos: todosForToday.length > 0,
    topTodo: todosForToday[0]?.text ?? null,
    // Owed follow-ups only — counting every stale contact makes the button a chore.
    followUpCount: applications.length + repliesOwed.length + starred.length,
    newJobCount: jobItems.length + freshJobItems.length,
    aiSkillCount: myAi.size,
    aiMarketText: aiMarketLine(candidate.primaryFunction)?.text ?? null,
    aiGapLabel: aiGapId ? (aiSkillItem(aiGapId)?.label ?? null) : null,
  }
  const dateSeed = `${candidate.id}:${now.toISOString().slice(0, 10)}`
  const pickFrom = <T>(pool: T[], salt: string): T | null =>
    pool.length === 0 ? null : pool[Math.floor(seededRandom(`${dateSeed}:${salt}`)() * pool.length)]

  const recentUnlocks = recentlyShown('unlock:', UNLOCK_REPEAT_DAYS)
  const unlockPick = pickFrom(
    UNLOCK_NUDGES.filter((n) => !n.done?.(ctx) && !recentUnlocks.has(n.id)),
    'unlock'
  )
  const unlock: DailyItem | null = unlockPick
    ? {
        key: `unlock:${unlockPick.id}`,
        title: unlockPick.title,
        detail: unlockPick.detailFor?.(ctx) ?? unlockPick.detail,
        href: withSrc(unlockPick.path),
      }
    : null

  // Check-in leads whenever they haven't checked in today; otherwise the
  // button walks through the rest in order, one per day.
  const relevantButtons = ACTION_BUTTONS.filter((b) => b.relevant?.(ctx) ?? true)
  const dayIndex = Math.floor(now.getTime() / DAY_MS)
  const button = relevantButtons.find((b) => b.id === 'check-in') ?? relevantButtons[dayIndex % relevantButtons.length]
  const action = { label: button.label(ctx), href: withSrc(button.path) }

  const recentQuotes = recentlyShown('quote:', QUOTE_REPEAT_DAYS)
  const quote =
    pickFrom(
      QUOTES.filter((q) => !recentQuotes.has(q.id)),
      'quote'
    ) ?? pickFrom(QUOTES, 'quote')

  const dayNumber = candidate.registrationCompletedAt
    ? Math.floor((now.getTime() - candidate.registrationCompletedAt.getTime()) / DAY_MS) + 1
    : null

  // One profile nudge, each kind at most once a week (the key carries the week).
  const week = Math.floor(now.getTime() / (7 * DAY_MS))
  onStep('profile nudge')
  // The nudge is optional, and its job-market check can hang (2026-12-04: one member sat here past the 45 s cap, so their email
  // was not sent and the run failed). By now it has run alongside the rest of the build; wait at most a few seconds more, then
  // send without it.
  const nudges = await Promise.race([
    nudgeP,
    new Promise<[]>((resolve) => { const t = setTimeout(() => resolve([]), NUDGE_WAIT_MS); t.unref?.() }),
  ])
  const nudge = nudges.find((n) => !shownKeys.has(`profile:${n.key}:${week}`))
  const fromProfile: DailyItem | null = nudge ? { key: `profile:${nudge.key}:${week}`, title: nudge.lead, detail: nudge.text, href: `${appUrl}${nudge.href}?src=job_search_daily` } : null

  // Once a week, in the first send that week: "Applied or reached out anywhere this week?"
  const weekKey = checkInWeekKey(getMondayOfWeek(now))
  const checkIn: WeeklyCheckIn | null = shownKeys.has(`checkin:${weekKey}`)
    ? null
    : {
        key: `checkin:${weekKey}`,
        rows: (['applications', 'outreach'] as const).map((kind) => ({
          kind,
          label: kind === 'applications' ? 'Applications' : 'Outreach',
          taps: CHECKIN_BUCKETS.map((bucket) => ({
            label: CHECKIN_BUCKET_LABEL[bucket],
            href: checkInUrl(appUrl, { candidateId: candidate.id, kind, bucket, weekKey, issuedAt: now.getTime() }),
          })),
        })),
      }

  // Its own key each week, so it is in one email a week. Kept the same as Home's: whichever shows first saves the week's choice.
  onStep('weekly fix')
  const coach = shownKeys.has(`coach:${weekKey}`) ? null : await coachP
  const coachFix = coach && !coach.acted ? { key: `coach:${weekKey}`, headline: coach.view.headline, why: coach.view.why, next: coach.view.next, href: `${appUrl}/dashboard?src=job_search_daily` } : null
  if (coach && coachFix) await commitCoachShown(candidate.id, coach).catch(() => {})

  const freshCount = jobItems.length + freshJobItems.length + likelyOpenings.length + companyMoves.length + (reconnect ? 1 : 0) + (article ? 1 : 0)

  return {
    firstName: candidate.firstName,
    streak: candidate.currentStreak,
    dayNumber,
    score,
    priorities,
    todos: todosListed,
    applications: applicationsShown,
    applicationsMoreCount: applicationsListed.length - applicationsShown.length,
    staleApplicationCount,
    networking: networkingListed,
    networkingMoreCount,
    jobs: { items: jobItems, fresh: freshJobItems },
    likelyOpenings,
    companyMoves,
    reconnect,
    article,
    unlock,
    fromProfile,
    action,
    quote,
    freshCount,
    whatChanged,
    matchCount: shortlist.breadth.marketSize,
    checkIn,
    coachFix,
  }
}

const CLOSED_REASONS = ['removed', 'expired', 'aged_out']

/** The inputs to "What changed for you": last week's count, retunes since the last email, saved jobs that closed unapplied. Never throws. */
async function loadWhatChanged(candidateId: string, matchesNow: number | null, since: Date, now: Date): Promise<string[]> {
  try {
    const [weekAgo, learned, saved] = await Promise.all([
      prisma.memberMatchSnapshot.findFirst({
        where: { candidateId, kind: 'daily', createdAt: { gte: new Date(now.getTime() - 9 * DAY_MS), lte: new Date(now.getTime() - 5 * DAY_MS) } },
        orderBy: { createdAt: 'asc' },
        select: { relevant: true },
      }),
      prisma.memberMatchSnapshot.findMany({
        where: { candidateId, kind: 'retune', createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { trigger: true, relevant: true, detail: true },
      }),
      prisma.trackedJob.findMany({
        where: { candidateId, source: 'job_board', savedAt: { not: null }, dismissedAt: null, OR: [{ jobPostingId: null }, { jobPosting: { appliedAt: null } }] },
        select: { sourceId: true },
        take: 500,
      }),
    ])
    const closedBeforeApplied =
      saved.length === 0
        ? 0
        : await prisma.exclusiveJobPosting.count({
            where: { id: { in: saved.map((t) => t.sourceId) }, archivedAt: { gte: since }, closeReason: { in: CLOSED_REASONS } },
          })
    return whatChangedLines({
      matchesNow,
      matchesWeekAgo: weekAgo?.relevant ?? null,
      learned: learned.map((r) => ({ trigger: r.trigger, after: r.relevant, before: (r.detail as { before?: { matches?: number } | null } | null)?.before?.matches ?? null, atLeast: (r.detail as { atLeast?: boolean } | null)?.atLeast === true })),
      closedBeforeApplied,
    })
  } catch (error) {
    console.error('Job Search Daily: what changed unavailable:', error)
    return []
  }
}

// Every item key in the content — logged after a successful send so none of
// these ever show again. Follow-ups aren't logged: they're tasks that stay
// until done.
export function shownItemKeys(content: JobSearchDailyContent): string[] {
  return [
    ...content.jobs.fresh.map((i) => i.key),
    ...content.jobs.items.map((i) => i.key),
    ...content.companyMoves.map((i) => i.key),
    ...content.likelyOpenings.map((i) => i.key),
    ...[content.reconnect, content.article, content.unlock, content.fromProfile].filter((i): i is DailyItem => !!i).map((i) => i.key),
    ...(content.quote ? [`quote:${content.quote.id}`] : []),
    ...(content.checkIn ? [content.checkIn.key] : []),
    ...(content.coachFix ? [content.coachFix.key] : []),
  ]
}

// Keys that come back around after a repeat window (unlock nudge, quote) —
// their existing row's shownAt gets bumped on each showing so the window
// restarts.
export function rotatingItemKeys(content: JobSearchDailyContent): string[] {
  return [...(content.unlock ? [content.unlock.key] : []), ...(content.quote ? [`quote:${content.quote.id}`] : [])]
}

// Whether there's anything worth sending today: something new, or
// something to do.
export function hasSomethingToSay(content: JobSearchDailyContent): boolean {
  return (
    content.freshCount > 0 ||
    content.priorities.length > 0 ||
    content.staleApplicationCount > 0 ||
    content.todos.length > 0 ||
    content.applications.length > 0 ||
    content.networking.length > 0
  )
}

// Where this week's points stand against an even pace to an A by Sunday.
function scoreStatus(earned: number, target: number, now: Date): ScoreStatus {
  if (earned >= target) return 'locked'
  const expected = expectedPointsByToday(target, now)
  if (earned >= expected) return 'onTrack'
  return earned >= expected / 2 ? 'behind' : 'atRisk'
}

// Points a candidate "should" have by this point in the week to be on pace
// for an A — linear over Monday through Sunday.
function expectedPointsByToday(target: number, now: Date): number {
  const dayIndex = (now.getUTCDay() + 6) % 7 // Mon=0 … Sun=6
  return Math.round((target * (dayIndex + 1)) / 7)
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * This week's hiring signals for the companies a member tracks. It used to read every company's signal for the week (~69,000 rows
 * with the company joined) and match names in memory, per member. The SQL keeps only rows that orgNamesMatch could accept (same
 * normalized name, same name without spaces, or one containing the other at 4+ characters); orgNamesMatch still makes the final call.
 */
async function loadTrackedCompanySignals(trackedNames: string[], weekStart: Date) {
  const keys = [...new Set(trackedNames.map(normalizeOrgName).filter(Boolean))]
  if (keys.length === 0) return []
  const tight = keys.map((k) => k.replace(/\s+/g, '')).filter((k) => k.length >= 4)
  const long = keys.filter((k) => k.length >= 4)
  // Normalized names hold only a-z, 0-9, spaces and &, so they need no LIKE escaping.
  const rows = await prisma.$queryRaw<{ companyId: string; name: string; openRolesTotal: number; rolesDelta4wk: number }[]>`
    SELECT s."companyId", c.name, s."openRolesTotal", s."rolesDelta4wk"
    FROM "CompanySignal" s JOIN "Company" c ON c.id = s."companyId"
    WHERE s."weekStartDate" = ${weekStart}
      AND (c."canonicalNameNormalized" = ANY(${keys})
        OR replace(c."canonicalNameNormalized", ' ', '') = ANY(${tight})
        OR (length(c."canonicalNameNormalized") >= 4 AND EXISTS (
          SELECT 1 FROM unnest(${long}::text[]) k
          WHERE c."canonicalNameNormalized" LIKE '%' || k || '%' OR k LIKE '%' || c."canonicalNameNormalized" || '%')))
    LIMIT 500`
  return rows.map((r) => ({ openRolesTotal: r.openRolesTotal, rolesDelta4wk: r.rolesDelta4wk, company: { id: r.companyId, name: r.name } }))
}

type FollowUpRow = Awaited<ReturnType<typeof getUnifiedFollowUps>>[number]

/**
 * The interview that leads Top 3: a booked one in the next week, else an invite with no time yet. Only interviews for a job the member
 * told us about ("I got an interview"), never a calendar guess.
 */
function pickUpcomingInterview(followUpRows: FollowUpRow[], now: Date): FollowUpRow | undefined {
  const interviewRows = followUpRows.filter((f) => f.needsKind === 'interview')
  return (
    interviewRows.find(
      (f) =>
        f.scheduledTime &&
        f.scheduledTime.getTime() >= now.getTime() &&
        f.scheduledTime.getTime() <= now.getTime() + INTERVIEW_SOON_DAYS * DAY_MS
    ) ?? interviewRows.find((f) => !f.scheduledTime)
  )
}

/**
 * A reply or thank-you owed that goes in Top 3. A calendar "interview" is a keyword guess, so a thank-you for one counts only when the
 * event names a company they applied to.
 */
function isTopFollowUp(f: FollowUpRow, appliedCompanies: { companyName: string | null }[]): boolean {
  if (f.kind !== 'needs-follow-up' || f.needsKind === 'interview') return false
  if (f.needsKind !== 'meeting' || f.meetingEventType !== 'INTERVIEW') return true
  const title = f.subtitle.toLowerCase()
  return appliedCompanies.some((j) => j.companyName && j.companyName.length >= 3 && title.includes(j.companyName.toLowerCase()))
}

/**
 * Whether Top 3 would lead with something urgent (isUrgentContent), from the follow-ups alone. Only the interview and the replies and
 * thank-yous owed can carry an urgent lead, and they rank first, so this is the same answer the full build gives. Kept pure for tests.
 */
export function topIsUrgent(followUpRows: FollowUpRow[], appliedCompanies: { companyName: string | null }[], now: Date): boolean {
  const interview = pickUpcomingInterview(followUpRows, now)
  if (interview) return !!interview.scheduledTime && URGENT_LEAD.test(`${capitalize(relativeDay(interview.scheduledTime, now))}:`)
  // Every reply or thank-you lead ("Overdue:", "Today:", "Waiting N days:", "Reply today:") is urgent.
  return followUpRows.some((f) => isTopFollowUp(f, appliedCompanies))
}

/**
 * The cheap check before building an urgent-only email: the member's follow-ups and applied companies, a few small reads, instead of
 * ranking them against the whole job board (~10-20 s each). On 2026-11-30 34 of 35 members were built in full only to be skipped as
 * not urgent, and the run took 301 s of its 300 s budget.
 */
export async function hasUrgentTop(candidateId: string, now = new Date()): Promise<boolean> {
  const [followUpRows, appliedCompanies] = await Promise.all([
    getUnifiedFollowUps(candidateId, 50, { applicationMaxAgeDays: APPLICATION_MAX_AGE_DAYS }),
    prisma.jobPosting.findMany({ where: { candidateId, companyName: { not: null } }, select: { companyName: true } }),
  ])
  return topIsUrgent(followUpRows, appliedCompanies, now)
}

// "today", "tomorrow", or the weekday — in Eastern time, which is where the
// email's 8am send is anchored.
function relativeDay(when: Date, now: Date): string {
  const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: DISPLAY_TZ })
  if (ymd(when) === ymd(now)) return 'today'
  if (ymd(when) === ymd(new Date(now.getTime() + DAY_MS))) return 'tomorrow'
  return when.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: DISPLAY_TZ,
  })
}

function dedupeOrgNames(names: string[]): string[] {
  const out: string[] = []
  for (const name of names) {
    if (!out.some((n) => orgNamesMatch(n, name))) out.push(name)
  }
  return out
}

function warmthRank(warmth: string): number {
  return warmth === 'HOT' ? 2 : warmth === 'WARM' ? 1 : 0
}


/**
 * The jobs a Job Search Daily email sends (MAX_JOBS): new jobs since the last send, ranked
 * by fit on the member's board, at the member's level only, good-or-better fits, the last
 * 72 hours first. Exported so the level gate (scripts) checks exactly what the email sends.
 */
export async function loadDailyJobPicks(
  candidate: Candidate,
  opts: { isCandidatePlus: boolean; since: Date; fitScoring: ReturnType<typeof emailFitScoringVersion>; shownKeys: ReadonlySet<string>; now: Date }
) {
  const { fitScoring, now } = opts
  const shortlist = await loadBoardShortlist({
    candidate,
    isCandidatePlus: opts.isCandidatePlus,
    where: { createdAt: { gte: opts.since } },
    size: 200,
    fitScoring,
    // A small strict market fills with bridge jobs (labelled "Worth a look") instead of a near-empty email.
    autoWidenTo: 60,
    // Mid-level and early-career jobs stay out of emails until the owner turns on
    // MID_LEVEL_IN_EMAILS / EARLY_CAREER_IN_EMAILS; the member's stage window applies.
    includeMidLevel: midLevelInEmails(),
    includeEarlyCareer: earlyCareerInEmails(),
    // No seniority ring in an email: a bridge job may relax place, industry or function, never
    // level (the ring's one-level-beyond jobs are for browsing the board).
    seniorityRing: false,
  })
  // Only jobs at the member's level (email-level-fit.ts): inside their stage window, and not
  // asking far more — or far fewer — years than they have.
  const fitting = emailSafeJobs(shortlist.open)
    .filter((p) => fitsMemberLevel(candidate, p))
    .filter((p) => {
      if (opts.shownKeys.has(`job:${p.id}`)) return false
      const bucket = boardListingFitBucketFor(fitScoring, candidate, p)
      return bucket === 'strong' || bucket === 'good'
    })
  // Every member gets every job that fits (owner's rule, 2026-10-16). Jobs posted in the
  // last 72 hours lead (applying early matters most); the rest fill the remaining slots.
  const freshJobs = fitting.filter((p) => isFresh(p, now)).slice(0, MAX_JOBS)
  const olderJobs = fitting.filter((p) => !isFresh(p, now)).slice(0, Math.max(0, MAX_JOBS - freshJobs.length))
  return { shortlist, fitting, freshJobs, olderJobs }
}
