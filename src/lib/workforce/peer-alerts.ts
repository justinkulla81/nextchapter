import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import { prisma } from '@/lib/prisma'
import { orgAppUrl } from '@/lib/org-hosts'
import { loadPeerCompare, relatedRfps } from './peer-compare-data'
import { fmtMoney, newAtPeers } from './peer-compare'

// Monday's peer alert (owner, 2026-12-10): each workforce organization hears when the metros it compares with (Talent Hub ›
// Compare with peers) announce a new initiative or data center project, with the grants posted that week that it could take to
// its state, county or city. Only when something is new; only to real organizations (a demo never emails); to its admins and
// board staff. Data use: one comparison per organization (see peer-compare-data.ts), a few dozen organizations a week.

const WEEK = 7 * 86_400_000
const ROLES = ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER'] as const

export async function sendPeerAlerts(now = new Date()): Promise<{ emails: number; orgs: number; checked: number }> {
  const orgs = await prisma.institution.findMany({
    where: { isDemo: false, orgType: { not: 'COLLEGE' } },
    select: { id: true, slug: true, name: true, profile: true, enabledFeatures: true, users: { where: { acceptedAt: { not: null }, revokedAt: null, role: { in: [...ROLES] } }, select: { invitedEmail: true } } },
  })
  const resend = process.env.RESEND_API_KEY ? createResend(process.env.RESEND_API_KEY, 'organization') : null
  const since = new Date(now.getTime() - WEEK)
  let emails = 0
  let checked = 0
  for (const o of orgs) {
    const to = [...new Set(o.users.map((u) => u.invitedEmail).filter(Boolean))]
    if (!to.length) continue
    checked++
    const data = await loadPeerCompare(o).catch(() => null)
    if (!data || 'missing' in data) continue
    const fresh = newAtPeers(data.peers, since, 6)
    const grants = (await relatedRfps(data.own.stat.st, 200).catch(() => [])).filter((r) => r.postedAt && r.postedAt >= since).slice(0, 5)
    if (!fresh.length && !grants.length) continue
    const link = orgAppUrl(o.slug, 'workforce', '/market/peers')
    const lines = [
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
    if (!resend) continue
    const subject = fresh.length ? `New at your peer metros: ${fresh[0].peer}${fresh.length > 1 ? ` and ${fresh.length - 1} more` : ''}` : `${grants.length} new grant${grants.length === 1 ? '' : 's'} tied to your peers' benefits`
    const r = await resend.emails.send({ from: 'NextChapter <support@launchyournextchapter.com>', to, subject, text: lines.join('\n') })
    if (!r.error) emails++
  }
  return { emails, orgs: emails, checked }
}
