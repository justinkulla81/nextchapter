import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { captureServerEvent } from '@/lib/posthog/server'
import { createResend } from '@/lib/email/resend-client'
import CrucibleWeeklyEmail from '@/emails/crucible-weekly'
import { weeklyChallenge } from '@/lib/crucible/weekly'
import { employedReportToken, weeklyUnsubscribeToken } from '@/lib/crucible/weekly-token'
import { NEN_BASE_URL } from '@/lib/crucible/proof'
import { refreshScenarioLibrary } from '@/lib/crucible/library'

// Monday: the NEN weekly challenge email, only to people who opted in
// (CrucibleSession.weeklyOptInAt, never opted out), one per email address,
// never to a suppressed address. Reads: opted-in sessions (narrow columns,
// at most 5,000) and the suppression rows for those addresses; once a week.
export const maxDuration = 300

const MAX_RECIPIENTS = 5000

export const GET = withCronRun('nen-weekly', async () => {
  const summary = { recipients: 0, sent: 0, suppressed: 0, errors: 0, skipped: '' }
  if (!process.env.RESEND_API_KEY) {
    summary.skipped = 'RESEND_API_KEY not set'
    return NextResponse.json(summary)
  }
  const week = weeklyChallenge()
  // The scenario library (Phase 4): measure every scenario and retire leaks. Its own failure never stops the email.
  const library = await refreshScenarioLibrary().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }))
  Object.assign(summary, { library })
  const rows = await prisma.crucibleSession.findMany({
    where: { weeklyOptInAt: { not: null }, weeklyOptOutAt: null, email: { not: null } },
    select: { id: true, email: true },
    orderBy: { startedAt: 'desc' },
    take: MAX_RECIPIENTS,
  })
  // Latest attempt per address.
  const byEmail = new Map<string, string>()
  for (const r of rows) {
    const e = r.email!.trim().toLowerCase()
    if (!byEmail.has(e)) byEmail.set(e, r.id)
  }
  // An address that opted out on any attempt is out.
  const optedOut = await prisma.crucibleSession.findMany({
    where: { email: { in: [...byEmail.keys()], mode: 'insensitive' }, weeklyOptOutAt: { not: null } },
    select: { email: true },
    take: MAX_RECIPIENTS,
  })
  for (const o of optedOut) byEmail.delete(o.email!.trim().toLowerCase())
  const suppressed = await prisma.mailingSuppression.findMany({ where: { email: { in: [...byEmail.keys()] } }, select: { email: true }, take: MAX_RECIPIENTS })
  for (const s of suppressed) {
    byEmail.delete(s.email.trim().toLowerCase())
    summary.suppressed++
  }

  const c = week.scenario.content
  const teaser = c.brief.length > 220 ? `${c.brief.slice(0, 217).trimEnd()}…` : c.brief
  const resend = createResend(process.env.RESEND_API_KEY)
  for (const [email, sessionId] of byEmail) {
    summary.recipients++
    try {
      const { error } = await resend.emails.send({
        from: 'noexperienceneeded.ai <support@launchyournextchapter.com>',
        replyTo: 'support@launchyournextchapter.com',
        to: email,
        subject: `This week's AI mistake: ${c.scenarioTitle}`,
        react: CrucibleWeeklyEmail({
          scenarioTitle: c.scenarioTitle,
          teaser,
          weeklyUrl: `${NEN_BASE_URL}/weekly`,
          unsubscribeUrl: `https://launchyournextchapter.com/api/unsubscribe/nen-weekly/${weeklyUnsubscribeToken(sessionId)}`,
          employedUrl: `${NEN_BASE_URL}/job?t=${employedReportToken(sessionId)}`,
        }),
      })
      if (error) summary.errors++
      else {
        summary.sent++
        captureServerEvent(sessionId, 'crucible_weekly_email_sent', { sessionId, weekKey: week.weekKey, scenarioId: week.scenario.id })
      }
    } catch {
      summary.errors++
    }
  }
  return NextResponse.json(summary)
})
