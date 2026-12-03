import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

// How many times we have emailed a person, split the way the owner asked (2026-12-03): newsletters (any list email, logged as a
// BROADCAST_SENT activity when it is sent, src/lib/mailing/editions.ts) and personal outreach (a one-to-one EMAIL we sent, from
// Gmail sync or logged by hand; drafts still waiting to be confirmed are not counted, the same rule as src/lib/mailing/audience.ts).

export const NEWSLETTER: Prisma.CrmActivityWhereInput = { type: 'BROADCAST_SENT' }
export const PERSONAL: Prisma.CrmActivityWhereInput = { type: 'EMAIL', direction: 'OUTBOUND', needsReview: false }

export interface EmailCounts { newsletters: number; lastNewsletter: Date | null; personal: number; lastPersonal: Date | null }
export const NO_EMAIL: EmailCounts = { newsletters: 0, lastNewsletter: null, personal: 0, lastPersonal: null }

/** Counts for a page of people: one grouped query over their activities (indexed by person). */
export async function emailCountsFor(personIds: string[]): Promise<Map<string, EmailCounts>> {
  const out = new Map<string, EmailCounts>()
  if (!personIds.length) return out
  const rows = await prisma.crmActivity.groupBy({
    by: ['personId', 'type'],
    where: { personId: { in: personIds }, OR: [NEWSLETTER, PERSONAL] },
    _count: { _all: true },
    _max: { occurredAt: true },
  })
  for (const r of rows) {
    if (!r.personId) continue
    const c = out.get(r.personId) ?? { ...NO_EMAIL }
    if (r.type === 'BROADCAST_SENT') { c.newsletters = r._count._all; c.lastNewsletter = r._max.occurredAt }
    else { c.personal = r._count._all; c.lastPersonal = r._max.occurredAt }
    out.set(r.personId, c)
  }
  return out
}

export const EMAILED_OPTIONS = [
  { value: '', label: 'Emailed or not' },
  { value: 'never', label: 'Never emailed' },
  { value: 'newsletter', label: 'Newsletters only' },
  { value: 'personal', label: 'Personal email only' },
  { value: 'both', label: 'Newsletters and personal' },
] as const
export type Emailed = Exclude<(typeof EMAILED_OPTIONS)[number]['value'], ''>
export const readEmailed = (v: string | undefined): Emailed | '' => (EMAILED_OPTIONS.some((o) => o.value === v) ? (v as Emailed | '') : '')

/** The People filter "Emailed". */
export function emailedWhere(e: Emailed): Prisma.CrmPersonWhereInput {
  const news = { activities: { some: NEWSLETTER } }
  const noNews = { activities: { none: NEWSLETTER } }
  const pers = { activities: { some: PERSONAL } }
  const noPers = { activities: { none: PERSONAL } }
  return e === 'never' ? { AND: [noNews, noPers] }
    : e === 'newsletter' ? { AND: [news, noPers] }
      : e === 'personal' ? { AND: [pers, noNews] }
        : { AND: [news, pers] }
}
