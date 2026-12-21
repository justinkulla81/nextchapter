// Coaching for movers (owner, 2026-12-21; rules in member-loops.ts). A workforce org gives one of its sign-ups 1 or 3
// coaching sessions from its fund (a COACHING_PACKAGE FundAward). The sessions go straight onto the person's account as an
// AccessGrant, the same row a coach code makes when redeemed, so they choose a coach and book through the usual coach
// booking, and each session the coach logs counts down (countCoachingSession). The organization sees counts only.
// No price is shown: the award's value is 0 unless an admin set the fund up with one.
//
// Data use: one write per award; the totals read the org's own coaching grants (a few dozen narrow rows per People view).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { activeFund } from '@/lib/higher-ed/fund'
import { sendCampaign } from '@/lib/higher-ed/outreach'
import { coachingTotals, isCoachingPackage, plansToMove } from './member-loops'

export const ORG_AWARD_SOURCE = 'org_award'

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
}

async function fundFor(institutionId: string) {
  const f = await activeFund(institutionId)
  if (f) return f
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: institutionId }, select: { name: true, programBrandName: true } })
  return prisma.resilienceFund.create({
    data: { institutionId, name: `${inst.programBrandName ?? inst.name} coaching`, description: 'Coaching sessions for people moving to the region.' },
    select: { id: true, name: true, description: true, goalCents: true, raisedCents: true },
  })
}

export async function giveCoaching(args: { institutionId: string; memberId: string; sessions: number; by: string }) {
  if (!isCoachingPackage(args.sessions)) return { error: 'Pick 1 or 3 sessions.' }
  const member = await prisma.institutionMember.findFirst({
    where: { id: args.memberId, institutionId: args.institutionId },
    select: { id: true, candidateId: true },
  })
  if (!member) return { error: 'That person isn’t in your program.' }
  if (!member.candidateId) return { error: 'They haven’t joined yet. You can give coaching once they sign in.' }
  const open = await prisma.accessGrant.findMany({
    where: { candidateId: member.candidateId, source: ORG_AWARD_SOURCE, revokedAt: null },
    select: { sessionsTotal: true, sessionsUsed: true, sourceId: true },
  })
  const awards = open.length
    ? await prisma.fundAward.findMany({ where: { id: { in: open.map((g) => g.sourceId!).filter(Boolean) }, fund: { institutionId: args.institutionId } }, select: { id: true } })
    : []
  const mine = new Set(awards.map((a) => a.id))
  if (open.some((g) => g.sourceId && mine.has(g.sourceId) && (g.sessionsTotal ?? 0) > g.sessionsUsed)) return { error: 'They still have sessions from you to use.' }
  const fund = await fundFor(args.institutionId)
  const award = await prisma.fundAward.create({
    data: { fundId: fund.id, memberId: member.id, awardType: 'COACHING_PACKAGE', valueCents: 0, awardedBy: args.by },
    select: { id: true },
  })
  await prisma.accessGrant.create({
    data: { candidateId: member.candidateId, feature: 'coaching', source: ORG_AWARD_SOURCE, sourceId: award.id, sessionsTotal: args.sessions, createdBy: args.by, note: fund.name.slice(0, 200) },
  })
  await sendCampaign({
    institutionId: args.institutionId,
    type: 'CUSTOM',
    subject: '{{brand}} is covering coaching for you',
    body: `Hi {{firstName}},

{{brand}} is covering {{sessions}} for your move. Choose a coach and book a time that suits you: {{link}}

{{brand}}`,
    createdBy: args.by,
    recipients: [{ memberId: member.id, extra: { sessions: args.sessions === 1 ? 'one coaching session' : `${args.sessions} coaching sessions` } }],
    linkFor: () => `${appUrl()}/dashboard/coaching-match`,
  }).catch((err) => console.error('[mover-coaching] email', err))
  return { id: award.id }
}

/** For each person, the coaching the organization gave them and how much is used (People page rows). */
export async function coachingByMember(institutionId: string) {
  const awards = await prisma.fundAward.findMany({
    where: { fund: { institutionId }, awardType: 'COACHING_PACKAGE', status: { not: 'REVOKED' } },
    orderBy: { awardedAt: 'desc' },
    take: 2000,
    select: { id: true, memberId: true },
  })
  const grants = awards.length
    ? await prisma.accessGrant.findMany({
        where: { source: ORG_AWARD_SOURCE, sourceId: { in: awards.map((a) => a.id) }, revokedAt: null },
        select: { candidateId: true, sourceId: true, sessionsTotal: true, sessionsUsed: true },
      })
    : []
  const memberOf = new Map(awards.map((a) => [a.id, a.memberId]))
  const byMember = new Map<string, { given: number; used: number }>()
  for (const g of grants) {
    const m = memberOf.get(g.sourceId!)
    if (!m) continue
    const cur = byMember.get(m) ?? { given: 0, used: 0 }
    byMember.set(m, { given: cur.given + (g.sessionsTotal ?? 0), used: cur.used + Math.min(g.sessionsUsed, g.sessionsTotal ?? g.sessionsUsed) })
  }
  return { byMember, totals: coachingTotals(grants) }
}

/** The member side: sessions the organization covers and how many are left. */
export async function myOrgCoaching(institutionId: string, memberId: string) {
  const awards = await prisma.fundAward.findMany({
    where: { memberId, fund: { institutionId }, awardType: 'COACHING_PACKAGE', status: { not: 'REVOKED' } },
    select: { id: true },
  })
  if (!awards.length) return null
  const grants = await prisma.accessGrant.findMany({
    where: { source: ORG_AWARD_SOURCE, sourceId: { in: awards.map((a) => a.id) }, revokedAt: null },
    select: { sessionsTotal: true, sessionsUsed: true },
  })
  if (!grants.length) return null
  const given = grants.reduce((n, g) => n + (g.sessionsTotal ?? 0), 0)
  const used = grants.reduce((n, g) => n + g.sessionsUsed, 0)
  return { given, left: Math.max(0, given - used) }
}

/**
 * Of these members, the ones whose own profile says they are moving (a move journey driven by relocating, or relocation
 * to other states or anywhere). Only asked for people who share why they joined (SHARE_NEEDS). Narrow: three JSON
 * fields per row, never the whole profile. Fail-soft: an error reads as nobody.
 */
export async function moversAmong(memberIds: string[]): Promise<Set<string>> {
  if (!memberIds.length) return new Set()
  try {
    const rows = await prisma.$queryRaw<{ id: string; journey: string | null; moveDriver: string | null; scope: string | null; open: boolean }[]>`
      select m.id, c.journey::text as journey, c."journeyDetails"->>'moveDriver' as "moveDriver",
             c."journeyDetails"->'relocation'->>'scope' as scope, c."openToRelocation" as open
      from "InstitutionMember" m join "CandidateProfile" c on c.id = m."candidateId"
      where m.id = any(${memberIds}::text[])`
    return new Set(rows.filter((r) => plansToMove({ sharedNeeds: true, journey: r.journey, moveDriver: r.moveDriver, relocationScope: r.scope, openToRelocation: r.open })).map((r) => r.id))
  } catch (err) {
    console.error('[mover-coaching] movers', err)
    return new Set()
  }
}
