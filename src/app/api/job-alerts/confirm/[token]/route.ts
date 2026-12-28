import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { inferJourney } from '@/lib/leads/infer-journey'
import { followFromConfirmedLead } from '@/lib/company-tracker/follow-from-email'
import { isMailScanner } from '@/lib/leads/lifecycle/prefill'

const KINDS = new Set(['job_alert', 'layoff_alert', 'deadline_reminders', 'course_path', 'ai_retraining'])

/** The confirm link in the first alert email (job search or layoff watch). Turns alerts on, guesses the journey, then shows the next step. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let to = new URL(`/jobs/alerts/confirmed?t=${encodeURIComponent(token)}`, request.url)
  try {
    const lead = await prisma.homepageLead.findUnique({
      where: { unsubscribeToken: token },
      select: { id: true, email: true, kind: true, source: true, searchQ: true, searchLoc: true, situation: true, confirmedAt: true, journeySlug: true },
    })
    // Only the confirmation email links here: count the click (people only; a scanner's prefetch still confirms, as before).
    if (lead && request.method === 'GET' && !isMailScanner(request.headers.get('user-agent'))) {
      captureServerEvent(lead.email, 'email_link_clicked', { email_kind: 'alert_confirmation', link_kind: 'confirm', jobId: null, leadKind: lead.kind, alreadyConfirmed: !!lead.confirmedAt })
    }
    // A course path: confirming lands on that path, and no journey is guessed from a function name.
    if (lead?.kind === 'course_path') {
      if (!lead.confirmedAt) {
        await prisma.homepageLead.update({ where: { id: lead.id }, data: { confirmedAt: new Date(), unsubscribedAt: null } })
        captureServerEvent(lead.email, 'alert_confirmed', { kind: lead.kind })
      }
      to = new URL(`/ai-courses/for/${encodeURIComponent(lead.searchQ)}/${encodeURIComponent(lead.situation.toLowerCase())}?confirmed=1`, request.url)
      return NextResponse.redirect(to)
    }
    // A region board's weekly job email: confirming returns to the region's alerts page, and no journey is guessed.
    if (lead?.kind === 'region_job_alert') {
      if (!lead.confirmedAt) {
        await prisma.homepageLead.update({ where: { id: lead.id }, data: { confirmedAt: new Date(), unsubscribedAt: null } })
        captureServerEvent(lead.email, 'alert_confirmed', { kind: lead.kind, region: lead.searchLoc })
      }
      return NextResponse.redirect(new URL(`/jobs/region/${encodeURIComponent(lead.searchLoc)}/alerts?confirmed=1`, request.url))
    }
    // AI retraining interest: confirming returns to the page, and no journey is guessed from a function name.
    if (lead?.kind === 'ai_retraining') {
      if (!lead.confirmedAt) {
        await prisma.homepageLead.update({ where: { id: lead.id }, data: { confirmedAt: new Date(), unsubscribedAt: null } })
        captureServerEvent(lead.email, 'alert_confirmed', { kind: lead.kind })
      }
      return NextResponse.redirect(new URL('/ai-retraining?confirmed=1', request.url))
    }
    if (lead && KINDS.has(lead.kind) && !lead.confirmedAt) {
      // An answer the same email gave in the journey picker beats a guess from the search words.
      const earlier = await prisma.homepageLead.findFirst({
        where: { email: lead.email, kind: 'journey', unsubscribedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { situation: true },
      })
      // Someone watching layoffs most likely has one close by: lead with that situation.
      const guess = (lead.kind === 'layoff_alert' || lead.kind === 'deadline_reminders') && !earlier ? { slug: 'laid-off', basis: 'search_words' as const } : inferJourney({ q: lead.searchQ, loc: lead.searchLoc }, earlier?.situation)
      await prisma.homepageLead.update({ where: { id: lead.id }, data: { confirmedAt: new Date(), unsubscribedAt: null, journeySlug: lead.journeySlug || guess.slug } })
      // The prompt on a job page saves up to three alerts for one address behind one email: the one click confirms them all.
      if (lead.kind === 'job_alert' && lead.source === 'job_page') {
        await prisma.homepageLead.updateMany({
          where: { email: lead.email, kind: 'job_alert', source: 'job_page', confirmedAt: null, unsubscribedAt: null, id: { not: lead.id } },
          data: { confirmedAt: new Date(), confirmSentAt: new Date(), journeySlug: guess.slug },
        })
      }
      captureServerEvent(lead.email, 'alert_confirmed', { kind: lead.kind })
      captureServerEvent(lead.email, 'journey_inferred', { situation: guess.slug, basis: guess.basis })
      // An employer page's box is a follow: a member with this email now has the company on their profile.
      await followFromConfirmedLead(lead)
    }
  } catch (error) {
    console.error('job alert confirm failed:', error instanceof Error ? error.message : error)
  }
  return NextResponse.redirect(to)
}
