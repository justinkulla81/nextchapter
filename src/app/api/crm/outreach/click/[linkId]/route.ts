import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withEmailAttribution } from '@/lib/marketing/email-attribution'
import { captureServerEvent } from '@/lib/posthog/server'
import { isHumanOutreachClick, linkKind, outreachKind, requestIp } from '@/lib/crm/outreach-human'

/**
 * Public by necessity — this URL is embedded in an email delivered to an
 * arbitrary mail client, which will never carry an admin session. The link
 * id itself (a cuid) is the only credential, same as any other email
 * tracking link; it authorizes nothing beyond "redirect to this one URL and
 * count it."
 *
 * Only a person's click is counted (src/lib/crm/outreach-human.ts): mail scanners open every link within moments of delivery, and
 * before 2026-12-19 those were counted too. Every request is still redirected.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params
  const link = await prisma.crmOutreachLink.findUnique({
    where: { id: linkId },
    select: {
      id: true,
      originalUrl: true,
      firstClickedAt: true,
      tracking: { select: { createdAt: true, activity: { select: { sourceRef: true, personId: true, person: { select: { email: true } } } } } },
    },
  })
  if (!link) return NextResponse.redirect('https://launchyournextchapter.com')

  const now = new Date()
  const human = isHumanOutreachClick({ ip: requestIp(request.headers), userAgent: request.headers.get('user-agent'), at: now, deliveredAt: link.tracking.createdAt })
  if (human) {
    await prisma.crmOutreachLink.update({
      where: { id: linkId },
      data: { clickCount: { increment: 1 }, firstClickedAt: link.firstClickedAt ?? now, lastClickedAt: now },
    })
    const activity = link.tracking.activity
    const { family, step } = outreachKind(activity?.sourceRef ?? null)
    const who = activity?.person?.email?.toLowerCase() || activity?.personId || `crm-link:${linkId}`
    captureServerEvent(who, 'lead_email_link_clicked', { family, step, linkKind: linkKind(link.originalUrl), linkId, personId: activity?.personId ?? null, first: !link.firstClickedAt })
  }

  // A link to our own site carries this link's id into the landing URL, so the visitor log can name the recipient.
  return NextResponse.redirect(withEmailAttribution(link.originalUrl, linkId))
}
