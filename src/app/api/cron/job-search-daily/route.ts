import { notLookingNow } from '@/lib/journey/journey'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { shouldSendWeeklyExtraForTier } from '@/lib/email/notification-tier'
import { hasAlreadySentToday } from '@/lib/email/send-log'
import { loadEngagementStates } from '@/lib/email/engagement'
import { sendJobSearchDaily } from '@/lib/email/send-job-search-daily'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'
import { sendsToday } from '@/lib/email/send-days'
import { warmSharedBoard } from '@/lib/jobs/board-shortlist'
import { finishesWithin, runStatus, stallsByStep } from '@/lib/job-search-daily/run-outcome'

// 360 s when run on its own (Run now); in the 12:00 bundle the bundle's 800 s applies.
export const maxDuration = 360

const BREAK_ANSWER_WINDOW_DAYS = 30
// Building one candidate's email is several queries plus a send, so a serial
// pass over every candidate outgrows the limit. A few workers share the list.
const CONCURRENCY = 2
// Memory: the shared board is ~1.4 GB resident (412,932 core + 145,757 early-career rows on 2026-11-13) and each worker
// ranks against it, so four workers outgrew the default 2 GB function and the instance was killed for memory (2026-11-13,
// manual run). vercel.json gives this route 4 GB, and even then four workers were killed for memory 110 s in (second
// manual run, same day), so two workers: ranking one member takes ~5-12 s, which leaves the ~30 queued members well inside
// DEADLINE_MS after the ~50 s board load.
// Stop starting new candidates here so the run finishes cleanly (and records
// its result) instead of being killed at the limit.
// 300 s, not 240: on 2026-11-18 31 members left one not started at 240 s. The 12:00 bundle's other jobs took at most ~420 s that week
// (board-warm 200, employer-brand-scan 182, the rest under 40), so 330 s here still ends the bundle inside its 800 s.
const DEADLINE_MS = 300_000
// One candidate that hangs (an outside call that never answers) must not hold a worker until the function is killed
// (it did on 2026-11-04). Past this the candidate counts as failed and the worker moves on; the send claim makes a
// re-run safe.
const PER_CANDIDATE_MS = 45_000
// The run answers by here even if something is still in flight (see the hard stop below).
const HARD_STOP_MS = 330_000
// Every member's email ranks jobs against the shared board, which a cold instance reads from the database before the first member
// can be built. On 2026-11-09 that load outlasted the per-member cap, so every member timed out behind it (one email went out eight
// minutes later, from the background). The board is loaded once here, outside the cap; if it is not there in this time the run
// fails at once with that said, instead of marking every member failed.
const BOARD_WARM_MS = 150_000

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms)
  })
  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

// Job Search Daily — every day at 12:00 UTC (8am ET), an hour ahead of the
// weekday-rotation email from candidate-email-dispatch. To keep a member to
// about one email a day it only goes out when there's something to say AND
//  - on a day the rotation email also goes out, only if the top item is urgent
//    (something due or owed), and
//  - for Essentials members and members who have gone quiet for 2+ weeks,
//    only if urgent and at most once a week; none once dormant (63+ days).
// Own opt-out flag, own send-log key.
export const GET = withCronRun('job-search-daily', async (_request, ctx) => {
  // Dial-back switch: JOB_SEARCH_DAILY_DAYS="1,3,5" sends only on those weekdays (0 = Sunday), to leave room under the email plan's
  // daily cap while cold outreach runs. Unset the variable to go back to every day.
  if (!sendsToday(process.env.JOB_SEARCH_DAILY_DAYS, new Date())) return NextResponse.json({ paused: 'weekday', days: process.env.JOB_SEARCH_DAILY_DAYS })

  const breakCutoff = new Date(Date.now() - BREAK_ANSWER_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  // Does the weekly rotation send something today (an active row for this weekday)?
  const rotationToday = (await prisma.candidateEmailSchedule.count({ where: { dayOfWeek: new Date().getUTCDay(), isActive: true } })) > 0
  const eligible = await prisma.candidateProfile.findMany({
    where: {
      registrationCompletedAt: { not: null },
      isSampleData: false,
      deactivatedAt: null,
      jobSearchDailyOptedOut: false,
    },
    select: {
      id: true,
      notificationTier: true,
      journey: true,
      journeyStage: true,
      currentJobStatus: true,
      // Saturday's "still searching?" answer — someone who said they're
      // managing their career or got an offer shouldn't get a daily search email.
      searchCheckIns: {
        where: { respondedAt: { gte: breakCutoff } },
        orderBy: { respondedAt: 'desc' },
        take: 1,
        select: { answer: true },
      },
    },
  })

  const queue = eligible.filter((candidate) => {
    if (!shouldSendWeeklyExtraForTier(candidate.notificationTier)) return false
    if (notLookingNow(candidate)) return false
    const lastAnswer = candidate.searchCheckIns[0]?.answer
    return !lastAnswer || lastAnswer === 'STILL_SEARCHING'
  })

  // Quiet members get the low-touch treatment (urgent only, weekly at most); long-dormant ones none.
  const engagement = await loadEngagementStates(queue.map((c) => c.id))

  const startedAt = Date.now()
  // Load the shared board and the occupation maps once, before any member, and say how long it took (a cold load is the slow part).
  if (queue.length > 0) {
    await ctx.progress({ step: 'loading the board', members: queue.length })
    const warm = await finishesWithin(warmSharedBoard(), BOARD_WARM_MS)
    await ctx.progress({ step: warm.ok ? 'board loaded' : 'board not loaded', ms: warm.ms, members: queue.length })
    if (!warm.ok) {
      console.error(`Job Search Daily: the board was not loaded in ${BOARD_WARM_MS}ms (${warm.reason}); no member was started`)
      return NextResponse.json({ error: 'board not loaded', reason: warm.reason, ms: warm.ms, checked: eligible.length, members: queue.length }, { status: 500 })
    }
  }
  let sent = 0
  let skippedNothingNew = 0
  let skippedNotUrgent = 0
  let failed = 0
  let skippedForTime = 0
  let next = 0

  // Where each member that ran past the per-member cap was, so the failure email says what was slow.
  const stalledAt: string[] = []
  // Seconds spent waiting on each step, summed over members (the build's reads run side by side, so this is the step it was
  // blocked on). The run event carries it, so a slow run says which part to make faster.
  const stepMs: Record<string, number> = {}

  type Outcome = 'already sent' | 'sent' | 'nothing new' | 'not urgent' | 'send failed' | 'other'
  // Returns the member's outcome instead of counting it: a member cut off at the cap keeps running in the background, and its late
  // outcome must not be counted on top of the failure (on 2026-11-25, 7 members were counted as both failed and finished).
  const processCandidate = async (candidate: (typeof queue)[number], onStep: (step: string) => void): Promise<Outcome> => {
    console.log('Job Search Daily: starting candidate', candidate.id, `${Date.now() - startedAt}ms in`)
    onStep('checking today\'s send')
    if (await hasAlreadySentToday(candidate.id, 'JOB_SEARCH_DAILY')) return 'already sent'
    const state = engagement.get(candidate.id) ?? 'active'
    if (state === 'dormant') return 'not urgent'
    const lowTouch = candidate.notificationTier === 'ESSENTIALS' || state === 'cooling'
    if (lowTouch) {
      const lastWeek = await prisma.jobSearchDailySend.findFirst({
        where: { candidateId: candidate.id, sentAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        select: { id: true },
      })
      if (lastWeek) return 'not urgent'
    }
    const result = await sendJobSearchDaily(candidate.id, { onlyIfUrgent: lowTouch || rotationToday, onStep })
    if (result.sent) return 'sent'
    if (result.reason === 'nothing new' || result.reason === 'not urgent' || result.reason === 'send failed') return result.reason
    return 'other'
  }
  // A short note after each member, so a run that is cut off still says how far it got.
  const noteProgress = () =>
    ctx.progress({ step: 'members', started: next, of: queue.length, sent, failed, ...(stalledAt.length ? { stalledAt: stallsByStep(stalledAt) } : {}) })
  // Workers pull the next candidate until none are left or the deadline
  // passes. Candidates not reached are counted, never silently lost.
  const worker = async () => {
    while (next < queue.length) {
      const candidate = queue[next++]
      if (Date.now() - startedAt > DEADLINE_MS) {
        skippedForTime++
        continue
      }
      let step = 'starting'
      let stepAt = Date.now()
      let done = false
      const closeStep = () => {
        const t = Date.now()
        stepMs[step] = (stepMs[step] ?? 0) + (t - stepAt)
        stepAt = t
      }
      const onStep = (s: string) => {
        if (done) return
        closeStep()
        step = s
      }
      try {
        const outcome = await withTimeout(processCandidate(candidate, onStep), PER_CANDIDATE_MS)
        if (outcome === 'sent') sent++
        else if (outcome === 'nothing new') skippedNothingNew++
        else if (outcome === 'not urgent') skippedNotUrgent++
        else if (outcome === 'send failed') failed++
      } catch (error) {
        failed++
        const timedOut = error instanceof Error && error.message.startsWith('timed out')
        if (timedOut) stalledAt.push(step)
        console.error('Job Search Daily failed for candidate', candidate.id, timedOut ? `at "${step}"` : '', error)
      }
      // A member cut off at the cap is closed here; its background work no longer counts.
      closeStep()
      done = true
      await noteProgress()
    }
  }
  // Hard stop: with 15 eligible members the run was still RUNNING after 6 minutes on 2026-11-04 and 2026-11-06 (the watchdog
  // then called it TIMED_OUT) although every candidate is capped at 45 s, so something outside the per-candidate cap hung.
  // Answer at HARD_STOP_MS whatever is still in flight, so the run is recorded FAILED with its counts and the log names the stall.
  let hardStopped = false
  let hardTimer: ReturnType<typeof setTimeout> | undefined
  const hardStop = new Promise<void>((resolve) => {
    hardTimer = setTimeout(() => {
      hardStopped = true
      resolve()
    }, HARD_STOP_MS)
  })
  await Promise.race([Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker)), hardStop])
  clearTimeout(hardTimer)
  if (hardStopped) {
    skippedForTime += Math.max(0, queue.length - next)
    console.error(`Job Search Daily: hard stop at ${HARD_STOP_MS}ms; ${next} of ${queue.length} candidates started, ${sent} sent, ${failed} failed`)
  }
  if (skippedForTime > 0) console.error(`Job Search Daily: ${skippedForTime} candidate(s) not reached before the ${DEADLINE_MS}ms deadline`)

  captureServerEvent('cron', 'job_search_daily_run', {
    checked: eligible.length,
    sent,
    skippedNothingNew,
    skippedNotUrgent,
    failed,
    skippedForTime,
    stalledAt: stallsByStep(stalledAt),
    stepSeconds: Object.fromEntries(Object.entries(stepMs).map(([k, v]) => [k, Math.round(v / 100) / 10])),
  })
  // Candidates left unsent (skipped for time, or failed) make the run FAILED so the job watchdog emails about
  // it. Re-running by hand is safe: anyone already sent today is skipped.
  return NextResponse.json(
    { checked: eligible.length, sent, skippedNothingNew, skippedNotUrgent, failed, skippedForTime, ...(stalledAt.length ? { stalledAt: stallsByStep(stalledAt) } : {}) },
    { status: runStatus({ failed, skippedForTime }) }
  )
}, { recordResult: true })
