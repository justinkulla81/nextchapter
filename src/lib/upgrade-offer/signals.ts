import 'server-only'
import { prisma } from '@/lib/prisma'
import { loadAddressableMarket } from '@/lib/profile/addressable-market'
import type { OfferSignals } from './triggers'

const DAY = 86_400_000

/**
 * Reads the data the offer rules need, one member at a time. The visit check comes first: a member who has not been here in 14 days gets
 * no offer (eligibleTriggers), so null is returned and nothing else is read.
 */
export async function loadOfferSignals(
  candidate: { id: string; registrationCompletedAt: Date | null },
  now = new Date(),
): Promise<OfferSignals | null> {
  const since = new Date(now.getTime() - 14 * DAY)
  const visits = await prisma.candidateVisitDay.count({ where: { candidateId: candidate.id, day: { gte: since } } })
  if (visits === 0) return null
  const [market, outreachLast14, contacts] = await Promise.all([
    loadAddressableMarket(candidate.id, { sizeOnly: true }).catch(() => null),
    prisma.outreachLog.count({ where: { candidateId: candidate.id, loggedAt: { gte: since } } }),
    prisma.supportNetworkContact.count({ where: { candidateId: candidate.id } }),
  ])
  return {
    openRoles: market?.marketReady ? market.local : null,
    roleLabel: market?.role?.label ?? null,
    placeLabel: market?.placeLabel ?? null,
    outreachLast14,
    contacts,
    tenureDays: candidate.registrationCompletedAt ? Math.floor((now.getTime() - candidate.registrationCompletedAt.getTime()) / DAY) : 0,
    activeRecently: true,
  }
}
