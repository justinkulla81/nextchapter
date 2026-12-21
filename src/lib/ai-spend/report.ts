import 'server-only'
import { prisma } from '@/lib/prisma'
import { featureCostService, ORG_COST_SERVICE, SYSTEM_COST_SERVICE, systemCapFromEnv, USER_COST_SERVICE, unitsToUsd, userCapsFromEnv } from './user-budget'
import { orgPolicy } from './user-scope'
import { blocksStarted, fullModelLimitUsd, hardStopUsd, type AiBudgetMode } from './org-pool'

// The month's real AI cost from the enforcing counters (ApiUsageCounter), for
// https://launchyournextchapter.com/support/admin/ai-spend: per member, per organization, per feature, and the system pool.
// Reads: at most 200 member rows, 200 organization rows, every feature row for the month (tens) and one system row, all by
// the (service, period) unique index; ~60 B each. A few page views a day.

export interface AiSpendReport {
  month: string
  /** Sum over every feature counter this month: members' and system jobs' calls together. */
  totalUsd: number
  systemUsd: number
  systemCapUsd: number
  userCapUsd: number
  paidUserCapUsd: number
  users: { userId: string; name: string | null; usd: number }[]
  /** budgetUsd is the included base; fullLimitUsd where calls move to the lighter model; hardStopUsd where they pause. */
  orgs: { orgId: string; name: string | null; usd: number; budgetUsd: number; mode: AiBudgetMode; overageBlocks: number; blocksStarted: number; fullLimitUsd: number; hardStopUsd: number; tier: 'full' | 'lighter' | 'paused' }[]
  features: { feature: string; usd: number }[]
}

const idOf = (period: string) => period.slice(period.indexOf(':') + 1)

export async function loadAiSpendReport(month: string): Promise<AiSpendReport> {
  const [userRows, orgRows, featureRows, system] = await Promise.all([
    prisma.apiUsageCounter.findMany({ where: { service: USER_COST_SERVICE, period: { startsWith: `${month}:` } }, orderBy: { count: 'desc' }, take: 200, select: { period: true, count: true } }),
    prisma.apiUsageCounter.findMany({ where: { service: ORG_COST_SERVICE, period: { startsWith: `${month}:` } }, orderBy: { count: 'desc' }, take: 200, select: { period: true, count: true } }),
    prisma.apiUsageCounter.findMany({ where: { service: { startsWith: featureCostService('') }, period: month }, orderBy: { count: 'desc' }, take: 500, select: { service: true, count: true } }),
    prisma.apiUsageCounter.findUnique({ where: { service_period: { service: SYSTEM_COST_SERVICE, period: month } }, select: { count: true } }),
  ])
  const userIds = userRows.map((r) => idOf(r.period))
  const orgIds = orgRows.map((r) => idOf(r.period))
  const [people, orgs, policies] = await Promise.all([
    userIds.length ? prisma.candidateProfile.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }) : [],
    orgIds.length ? prisma.institution.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } }) : [],
    Promise.all(orgIds.map((id) => orgPolicy(id))),
  ])
  const nameOf = new Map(people.map((p) => [p.id, [p.firstName, p.lastName].filter(Boolean).join(' ') || null]))
  const orgName = new Map(orgs.map((o) => [o.id, o.name]))
  const caps = userCapsFromEnv()
  return {
    month,
    totalUsd: unitsToUsd(featureRows.reduce((n, r) => n + r.count, 0)),
    systemUsd: unitsToUsd(system?.count ?? 0),
    systemCapUsd: systemCapFromEnv(),
    userCapUsd: caps.freeUsd,
    paidUserCapUsd: caps.paidUsd,
    users: userRows.map((r) => ({ userId: idOf(r.period), name: nameOf.get(idOf(r.period)) ?? null, usd: unitsToUsd(r.count) })),
    orgs: orgRows.map((r, i) => {
      const p = policies[i]
      const usd = unitsToUsd(r.count)
      const full = fullModelLimitUsd(p)
      const stop = hardStopUsd(p)
      return {
        orgId: idOf(r.period),
        name: orgName.get(idOf(r.period)) ?? null,
        usd,
        budgetUsd: p.baseUsd,
        mode: p.mode,
        overageBlocks: p.overageBlocks,
        blocksStarted: blocksStarted(p, usd),
        fullLimitUsd: full,
        hardStopUsd: stop,
        tier: usd >= stop ? 'paused' : usd > full ? 'lighter' : 'full',
      }
    }),
    features: featureRows.map((r) => ({ feature: r.service.slice(featureCostService('').length), usd: unitsToUsd(r.count) })),
  }
}
