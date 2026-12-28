import { NextResponse, after, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { CAMPAIGN_COOKIE, campaignTarget, readCampaignLinks } from '@/lib/workforce/edo-reports'
import { notifyCampaignVisit } from '@/lib/notifications/org-feed-sources'
import { BOARD_LINK_PARAM } from '@/lib/regions/board-visits'

// A campaign link an organization puts in an ad or a post (Workforce Hub › Reports › Campaign report): counts the visit for
// the link and its market, remembers the link for 30 days so a sign-up is credited to it (he_member_joined), and sends the
// visitor on. Counts only: nothing about the visitor is stored but an anonymous id. Crawlers and link previews are not counted.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|monitor|curl|wget|python|headless/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; link: string }> }) {
  const { slug, link } = await params
  const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true, enabledFeatures: true } })
  if (!inst) return NextResponse.redirect(new URL('/', request.url))
  const found = readCampaignLinks(inst.enabledFeatures).find((l) => l.key === link)
  const to = new URL(campaignTarget(found?.target ?? null, slug), request.url)
  // A link to a region board carries its key, so the board's visitor count credits the link (src/lib/regions/board-visits.ts).
  if (found && to.pathname.startsWith('/jobs/region/')) to.searchParams.set(BOARD_LINK_PARAM, found.key)
  const res = NextResponse.redirect(to)
  if (!found) return res
  const ua = request.headers.get('user-agent') ?? ''
  if (!BOT.test(ua) && !request.headers.get('next-router-prefetch')) {
    const visitor = `campaign:${crypto.randomUUID()}`
    captureServerEvent(visitor, 'campaign_link_visited', { institutionId: inst.id, slug, campaignLink: found.key, market: found.market })
    // The first visit and the milestones go in the organization's feed; counted after the redirect is sent.
    after(() => notifyCampaignVisit(inst.id, { key: found.key, label: found.label }))
    res.cookies.set(CAMPAIGN_COOKIE, `${slug}|${found.key}`, { maxAge: 30 * 86_400, httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  }
  res.headers.set('Cache-Control', 'no-store')
  return res
}
