import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordCandidateEmailSent, trackEmailSent } from '@/lib/email/send-log'
import { neutralizeEmailSubject } from '@/lib/email/neutral-subject'
import { captureServerEvent } from '@/lib/posthog/server'
import {
  buildJobSearchDaily,
  shownItemKeys,
  rotatingItemKeys,
  hasSomethingToSay,
  hasUrgentTop,
  type JobSearchDailyContent,
} from '@/lib/job-search-daily/build'
import JobSearchDailyEmail from '@/emails/job-search-daily'
import { isUrgentContent, URGENT_LEAD } from '@/lib/job-search-daily/urgent'
import { buildClickUrl, wrapHrefs } from '@/lib/job-search-daily/click-link'
import { candidateUnsubscribeUrl } from '@/lib/email/signed-links'
import { recordMatchSnapshot } from '@/lib/personalization/match-snapshot'
import { matchInputsOf } from '@/lib/personalization/match-inputs'

type SendResult = { sent: true } | { sent: false; reason: string }

// The subject leads with the single freshest thing in the email, so the
// inbox line itself is different every day instead of a fixed title.
function buildSubject(content: JobSearchDailyContent): string {
  const jobs = content.jobs.items.length + content.jobs.fresh.length
  const freshJobs = content.jobs.fresh.length
  const move = content.companyMoves[0]
  const owed = content.applications.length + content.networking.length
  // Lead with the most time-sensitive thing, when there is one.
  const top = content.priorities[0]
  if (top && URGENT_LEAD.test(top.lead))
    return `${top.lead.replace(/:$/, '')}: ${top.text}`.slice(0, 90)
  if (freshJobs > 0) return `${freshJobs} new role${freshJobs === 1 ? '' : 's'} posted in the last 72 hours — apply first`
  if (jobs > 0 && move) return `${jobs} new role${jobs === 1 ? '' : 's'} for you, and ${lowerFirst(move.title)}`
  if (jobs > 0) return `${jobs} new role${jobs === 1 ? '' : 's'} that fit you`
  if (move) return move.title
  if (content.score?.status === 'locked') return "Your A is locked in. Here's today"
  if (owed > 0) return `${owed} follow-up${owed === 1 ? '' : 's'} for today`
  if (content.todos.length > 0) return 'Your to-dos for today'
  return 'Your day, in one minute'
}

function lowerFirst(s: string): string {
  // Company names lead most titles, so only lowercase a leading common word.
  return /^(Your|A|The)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s
}

export async function sendJobSearchDaily(
  candidateId: string,
  options: { dryRun?: boolean; toOverride?: string; onlyIfUrgent?: boolean; onStep?: (step: string) => void } = {}
) {
  const onStep = options.onStep ?? (() => {})
  const now = new Date()
  // An urgent-only email (Monday-style rotation days, quiet members) is decided by the follow-ups alone: check them before the
  // full build, which ranks the member against the whole job board. A test send (toOverride) or dry run always builds.
  if (options.onlyIfUrgent && !options.dryRun && !options.toOverride) {
    onStep('checking for something urgent')
    if (!(await hasUrgentTop(candidateId, now))) return { sent: false, reason: 'not urgent' } as SendResult
  }
  onStep('loading the member')
  const candidate = await prisma.candidateProfile.findUniqueOrThrow({
    where: { id: candidateId },
  })
  const content = await buildJobSearchDaily(candidate, now, onStep)

  // No fluff: with nothing new and nothing to do, skip the day rather than
  // send a line and a score.
  if (!hasSomethingToSay(content)) {
    return { sent: false, reason: 'nothing new', content } as SendResult & {
      content: JobSearchDailyContent
    }
  }

  if (options.onlyIfUrgent && !isUrgentContent(content)) return { sent: false, reason: 'not urgent' } as SendResult

  const subject = neutralizeEmailSubject(buildSubject(content), candidate.confidentialSearchMode)
  if (options.dryRun) return { sent: false, reason: 'dry run', content, subject }

  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set — skipping Job Search Daily.')
    return { sent: false, reason: 'no RESEND_API_KEY' } as SendResult
  }

  let to = options.toOverride
  if (!to) {
    const admin = createAdminClient()
    const { data: userData } = await admin.auth.admin.getUserById(candidate.userId)
    to = userData.user?.email ?? undefined
  }
  if (!to) return { sent: false, reason: 'no email' } as SendResult

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const weekday = now.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'America/New_York',
  })

  // Claim the day before sending (same idempotency as the weekday
  // rotation) — a test send to an override address doesn't claim it.
  if (!options.toOverride && !(await recordCandidateEmailSent(candidateId, 'JOB_SEARCH_DAILY'))) {
    return { sent: false, reason: 'already sent today' } as SendResult
  }

  // Links in real sends go through our own click tracker (test sends stay plain).
  const sendId = crypto.randomUUID()
  const tracked = options.toOverride ? content : wrapHrefs(content, (url) => buildClickUrl(appUrl, sendId, url))

  const resend = createResend(process.env.RESEND_API_KEY)
  onStep('sending')
  const { data: sendData, error } = await resend.emails.send({
    from: 'NextChapter <support@launchyournextchapter.com>',
    replyTo: 'support@launchyournextchapter.com',
    to,
    subject,
    react: JobSearchDailyEmail({
      content: tracked,
      masthead: candidate.confidentialSearchMode ? 'NextChapter Daily' : 'Job Search Daily',
      weekday,
      appUrl,
      unsubscribeUrl: candidateUnsubscribeUrl(appUrl, candidate.id, 'jobSearchDaily'),
    }),
  })

  if (error) {
    console.error('Failed to send Job Search Daily:', error)
    if (!options.toOverride) {
      // Release the claim so a retry the same day can still send.
      await prisma.candidateEmailSendLog
        .deleteMany({
          where: {
            candidateId,
            emailKey: 'JOB_SEARCH_DAILY',
            sentAt: { gte: now },
          },
        })
        .catch(() => {})
    }
    return { sent: false, reason: 'send failed' } as SendResult
  }

  if (!options.toOverride) {
    onStep('recording the send')
    // Keyed by Resend's email id so the webhook can attribute delivery,
    // opens and clicks to this candidate (see applyResendEvent).
    if (sendData?.id) {
      await prisma.jobSearchDailySend
        .create({ data: { id: sendId, candidateId, resendEmailId: sendData.id } })
        .catch((e) => console.error('Failed to record Job Search Daily send:', e))
    }
    // Today's strict match count, for next week's "What changed for you" trend.
    if (content.matchCount !== null) {
      await recordMatchSnapshot({
        candidateId,
        kind: 'daily',
        inputs: matchInputsOf(candidate as unknown as Record<string, unknown>),
        state: { counts: { checked: null, matches: content.matchCount, strong: null }, ms: null },
      })
    }
    const keys = shownItemKeys(content)
    await prisma.jobSearchDailyItem.createMany({
      data: keys.map((itemKey) => ({ candidateId, itemKey })),
      skipDuplicates: true,
    })
    // Unlock nudges and quotes come back around after their repeat
    // window, so their row already exists the second time — bump shownAt
    // to restart the window.
    await prisma.jobSearchDailyItem.updateMany({
      where: { candidateId, itemKey: { in: rotatingItemKeys(content) } },
      data: { shownAt: now },
    })
    trackEmailSent(candidateId, 'JOB_SEARCH_DAILY')
    captureServerEvent(candidateId, 'job_search_daily_sent', {
      scoreStatus: content.score?.status ?? null,
      priorityCount: content.priorities.length,
      topPriorityLead: content.priorities[0]?.lead ?? null,
      staleApplicationCount: content.staleApplicationCount,
      todoCount: content.todos.length,
      applicationFollowUpCount: content.applications.length,
      networkingFollowUpCount: content.networking.length,
      jobCount: content.jobs.items.length + content.jobs.fresh.length,
      freshJobCount: content.jobs.fresh.length,
      companyMoveCount: content.companyMoves.length,
      hasReconnect: !!content.reconnect,
      hasArticle: !!content.article,
      unlockId: content.unlock?.key ?? null,
      actionLabel: content.action.label,
      quoteId: content.quote?.id ?? null,
      freshCount: content.freshCount,
    })
  }

  return { sent: true } as SendResult
}
