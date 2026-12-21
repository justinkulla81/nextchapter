import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { CAMPAIGN } from './plan'
import { FOLLOW_UP_AFTER_DAYS, FOLLOW_UP_KEY, FOLLOW_UP_UNTIL_DAYS, followUpCopy, followUpSkip, isFollowUpKey } from './follow-up'
import { outreachEnabled } from './queue'

const READ_LIMIT = 200

export interface FollowUpResult { looked: number; queued: number; skipped: Record<string, number> }

/**
 * Queues the one follow-up for each employer-HR layoff email sent 5 to 12 days ago that has had no answer (follow-up.ts). One edition per
 * person, keyed on the first email's recipient, so a run that repeats never sends twice. The mailing-send cron sends it inside the layoff
 * window, pacing and caps, from the same address as the first, BCC to Justin.
 * Reads per run: at most 200 recipient rows of the last 12 days' HR editions (narrow columns), their titles, suppressions and inbound
 * CRM activity for those people, and the existing follow-up keys. Hourly, that is well under 1 MB a day.
 */
export async function queueOutreachFollowUps(now = new Date()): Promise<FollowUpResult> {
  const out: FollowUpResult = { looked: 0, queued: 0, skipped: {} }
  if (!outreachEnabled()) { out.skipped['switched off'] = 1; return out }
  const rows = await prisma.mailingEditionRecipient.findMany({
    where: {
      excluded: false,
      sentAt: { gte: new Date(now.getTime() - FOLLOW_UP_UNTIL_DAYS * 86_400_000), lte: new Date(now.getTime() - FOLLOW_UP_AFTER_DAYS * 86_400_000) },
      edition: { campaign: CAMPAIGN, audience: 'outplacement', NOT: { key: { contains: FOLLOW_UP_KEY } } },
    },
    orderBy: { sentAt: 'asc' },
    take: READ_LIMIT,
    select: {
      id: true, email: true, personId: true, sentAt: true, repliedAt: true, bouncedAt: true, complainedAt: true, unsubscribedAt: true,
      edition: { select: { id: true, key: true, title: true, subject: true, warnNoticeId: true, bccEmail: true } },
    },
  })
  const firsts = rows.filter((r) => !isFollowUpKey(r.edition.key))
  if (firsts.length === 0) return out
  const keyOf = (r: (typeof firsts)[number]) => `${r.edition.key}${FOLLOW_UP_KEY}${r.id}`
  const emails = [...new Set(firsts.map((r) => r.email.toLowerCase()))]
  const personIds = [...new Set(firsts.map((r) => r.personId).filter((x): x is string => !!x))]
  const noticeIds = [...new Set(firsts.map((r) => r.edition.warnNoticeId).filter((x): x is string => !!x))]
  const [existing, suppressed, people, inbound, notices] = await Promise.all([
    prisma.mailingEdition.findMany({ where: { key: { in: firsts.map(keyOf) } }, select: { key: true } }),
    prisma.mailingSuppression.findMany({ where: { email: { in: emails } }, select: { email: true } }),
    prisma.crmPerson.findMany({ where: { id: { in: personIds } }, select: { id: true, affiliations: { where: { isPrimary: true }, take: 1, select: { title: true } } } }),
    prisma.crmActivity.findMany({
      where: { personId: { in: personIds }, direction: 'INBOUND', occurredAt: { gte: new Date(now.getTime() - FOLLOW_UP_UNTIL_DAYS * 86_400_000) } },
      select: { personId: true, occurredAt: true },
    }),
    prisma.warnNotice.findMany({ where: { id: { in: noticeIds } }, select: { id: true, employer: true } }),
  ])
  const done = new Set(existing.map((e) => e.key))
  const blocked = new Set(suppressed.map((s) => s.email.toLowerCase()))
  const titleOf = new Map(people.map((p) => [p.id, p.affiliations[0]?.title ?? null]))
  const employerOf = new Map(notices.map((n) => [n.id, n.employer]))

  for (const r of firsts) {
    out.looked++
    const key = keyOf(r)
    if (done.has(key)) { out.skipped['already queued'] = (out.skipped['already queued'] ?? 0) + 1; continue }
    const skip = followUpSkip({
      sentAt: r.sentAt, repliedAt: r.repliedAt, bouncedAt: r.bouncedAt, complainedAt: r.complainedAt, unsubscribedAt: r.unsubscribedAt,
      title: r.personId ? titleOf.get(r.personId) ?? null : null,
      suppressed: blocked.has(r.email.toLowerCase()),
      inboundSince: !!r.personId && !!r.sentAt && inbound.some((a) => a.personId === r.personId && a.occurredAt >= r.sentAt!),
    }, now)
    const employer = r.edition.warnNoticeId ? employerOf.get(r.edition.warnNoticeId) : null
    const reason = skip ?? (employer ? null : 'no employer')
    if (reason) { out.skipped[reason] = (out.skipped[reason] ?? 0) + 1; continue }
    const copy = followUpCopy(employer!)
    try {
      const edition = await prisma.mailingEdition.create({
        data: {
          key,
          title: `${r.edition.title.replace(/ · version .*$/, '')} · follow-up`,
          // The same subject, so it sits in the first email's thread and a reply to either is matched.
          subject: r.edition.subject,
          bodyHtml: copy.bodyHtml,
          status: 'SENDING',
          sendStartedAt: now,
          createdByEmail: 'layoff-follow-up',
          campaign: CAMPAIGN,
          warnNoticeId: r.edition.warnNoticeId,
          audience: 'outplacement',
          bccEmail: r.edition.bccEmail,
          recipients: { create: [{ email: r.email, personId: r.personId, source: 'ADDED_THIS_EDITION' }] },
        },
        select: { id: true },
      })
      out.queued++
      captureServerEvent('system', 'layoff_outreach_follow_up_queued', {
        noticeId: r.edition.warnNoticeId, employer, editionId: edition.id, firstEditionId: r.edition.id, firstRecipientId: r.id,
        daysSinceFirst: r.sentAt ? Math.round((now.getTime() - r.sentAt.getTime()) / 86_400_000) : null,
      })
    } catch (e) {
      // A unique key clash means another run queued it first.
      out.skipped['already queued'] = (out.skipped['already queued'] ?? 0) + 1
      if (!(e instanceof Error && /Unique constraint/i.test(e.message))) console.error('Layoff follow-up not queued for', r.email, e)
    }
  }
  return out
}
