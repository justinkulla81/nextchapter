import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import { prisma } from '@/lib/prisma'
import { orgAppUrl } from '@/lib/org-hosts'
import { loadPeerCompare, relatedRfps } from './peer-compare-data'
import { fmtMoney, newAtPeers } from './peer-compare'
import { readCampaignLinks } from './edo-reports'
import { campaignWeekLines, groupCampaignWeek } from './campaign-week'

// Monday's peer alert (owner, 2026-12-10): each workforce organization hears when the metros it compares with (Talent Hub ›
// Compare with peers) announce a new initiative or data center project, with the grants posted that week that it could take to
// its state, county or city. Only when something is new; only to real organizations (a demo never emails); to its admins and
// board staff. Data use: one comparison per organization (see peer-compare-data.ts), a few dozen organizations a week.
// Campaign links (owner, 2026-12-23): last week's visits and sign-ups per link go in the same email, only when there were any. One
// grouped read of the week's campaign events for every organization (by the event and createdAt index; a few hundred tiny rows).

const WEEK = 7 * 86_400_000
const ROLES = ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER'] as const

export async function sendPeerAlerts(now = new Date()): Promise<{ emails: number; orgs: number; checked: number }> {
  const orgs = await prisma.institution.findMany({
    where: { isDemo: false, orgType: { not: 'COLLEGE' } },
    select: { id: true, slug: true, name: true, profile: true, enabledFeatures: true, users: { where: { acceptedAt: { not: null }, revokedAt: null, role: { in: [...ROLES] } }, select: { invitedEmail: true } } },
  })
  const resend = process.env.RESEND_API_KEY ? createResend(process.env.RESEND_API_KEY, 'organization') : null
  const since = new Date(now.getTime() - WEEK)
  const campaignRows = await prisma.$queryRaw<{ org: string; link: string; event: string; n: bigint }[]>`
    select properties->>'institutionId' as org, properties->>'campaignLink' as link, event, count(*) as n from "AnalyticsEvent"
    where event in ('campaign_link_visited', 'he_member_joined') and "createdAt" >= ${since} and "createdAt" < ${now}
      and properties->>'campaignLink' is not null and properties->>'institutionId' is not null
    group by 1, 2, 3`.catch(() => [])
  const campaigns = groupCampaignWeek(campaignRows)
  let emails = 0
  let checked = 0
  for (const o of orgs) {
    const to = [...new Set(o.users.map((u) => u.invitedEmail).filter(Boolean))]
    if (!to.length) continue
    checked++
    const campaign = campaignWeekLines(readCampaignLinks(o.enabledFeatures), campaigns.get(o.id), orgAppUrl(o.slug, 'workforce', '/workforce-hub/board?r=campaign'))
    const data = await loadPeerCompare(o).catch(() => null)
    const peered = !!data && !('missing' in data)
    const fresh = peered ? newAtPeers(data.peers, since, 6) : []
    const grants = peered ? (await relatedRfps(data.own.stat.st, 200).catch(() => [])).filter((r) => r.postedAt && r.postedAt >= since).slice(0, 5) : []
    if (!fresh.length && !grants.length && !campaign) continue
    const link = orgAppUrl(o.slug, 'workforce', '/hub/compare')
    const peerLines = !fresh.length && !grants.length ? [] : [
      `Here's what's new at the metros ${o.name} compares with this week:`,
      '',
      ...fresh.map((f) => {
        const url = 'sourceUrl' in f.item ? f.item.sourceUrl : f.item.url
        const label = 'name' in f.item ? f.item.name : f.item.title
        const dollars = 'dollars' in f.item && f.item.dollars ? ` (${fmtMoney(f.item.dollars)})` : ''
        return `• ${f.peer}: ${label}${dollars}. ${url}`
      }),
      ...(grants.length
        ? ['', 'Grants and RFPs posted this week, to apply for or take to your state, county or city:', '', ...grants.map((g) => `• ${g.title} (${g.agency}${g.closesAt ? `, closes ${g.closesAt.toISOString().slice(0, 10)}` : ''}). ${g.url}`)]
        : []),
      '',
      `How you compare, and what your peers do that you don't: ${link}`,
    ]
    const lines = [...(campaign ? campaign.lines : []), ...(campaign && peerLines.length ? ['', ''] : []), ...peerLines]
    if (!resend) continue
    const subject = fresh.length
      ? `New at your peer metros: ${fresh[0].peer}${fresh.length > 1 ? ` and ${fresh.length - 1} more` : ''}`
      : grants.length
        ? `${grants.length} new grant${grants.length === 1 ? '' : 's'} tied to your peers' benefits`
        : `Your campaign links last week: ${campaign!.visits.toLocaleString('en-US')} visit${campaign!.visits === 1 ? '' : 's'}`
    const r = await resend.emails.send({ from: 'NextChapter <support@launchyournextchapter.com>', to, subject, text: lines.join('\n') })
    if (!r.error) emails++
  }
  return { emails, orgs: emails, checked }
}
