// Households (owner, 2026-12-21; rules in member-loops.ts). A workforce org's participant moving with a partner who also
// needs a job gets one link to share themselves (copy, or a mailto from their own email: NextChapter never sends it). The
// partner's sign-up on that link puts them on the organization's list and in the household; once they join (the welcome
// step), the household is complete. The organization counts households: participants minus partners who joined.
//
// Data use: single-row reads and writes by token or member id; the count is two count(*) queries per People view.
// Fail-soft: HouseholdLink is added by prisma/manual/2026-12-21-member-loops.sql; until it runs, reads answer "none".

import 'server-only'
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { selfJoinFields } from './member-anonymity'
import { householdCount, isHouseholdToken } from './member-loops'

export async function myHousehold(memberId: string) {
  try {
    const link = await prisma.householdLink.findUnique({ where: { inviterMemberId: memberId }, select: { token: true, partnerMemberId: true, joinedAt: true } })
    if (link) return { role: 'inviter' as const, ...link }
    const asPartner = await prisma.householdLink.findUnique({ where: { partnerMemberId: memberId }, select: { token: true } })
    return asPartner ? { role: 'partner' as const, token: asPartner.token, partnerMemberId: memberId, joinedAt: null } : null
  } catch {
    return null
  }
}

/** The inviter's one link, made on first ask. */
export async function ensureHouseholdLink(institutionId: string, memberId: string): Promise<{ token: string; created: boolean } | { error: string }> {
  try {
    const existing = await prisma.householdLink.findUnique({ where: { inviterMemberId: memberId }, select: { token: true } })
    if (existing) return { token: existing.token, created: false }
    const partnerOf = await prisma.householdLink.findUnique({ where: { partnerMemberId: memberId }, select: { id: true } })
    if (partnerOf) return { error: 'You joined through your partner’s link, so you’re already in their household.' }
    const token = randomBytes(18).toString('base64url')
    await prisma.householdLink.create({ data: { institutionId, inviterMemberId: memberId, token } })
    return { token, created: true }
  } catch (err) {
    console.error('[household] link', err)
    return { error: 'Partner links aren’t switched on here yet. Try again later.' }
  }
}

export async function householdByToken(slug: string, token: string) {
  if (!isHouseholdToken(token)) return null
  try {
    const link = await prisma.householdLink.findUnique({ where: { token }, select: { id: true, institutionId: true, inviterMemberId: true, partnerMemberId: true } })
    if (!link) return null
    const [inst, inviter] = await Promise.all([
      prisma.institution.findUnique({ where: { id: link.institutionId }, select: { id: true, slug: true, name: true, programBrandName: true, logoUrl: true, accentColor: true, orgType: true } }),
      prisma.institutionMember.findUnique({ where: { id: link.inviterMemberId }, select: { firstName: true } }),
    ])
    if (!inst || inst.slug !== slug) return null
    return { link, inst, inviterFirstName: inviter?.firstName ?? null }
  } catch {
    return null
  }
}

/** The partner's sign-up on the link: name and email onto the organization's list, in the inviter's household. */
export async function signUpPartner(args: { slug: string; token: string; firstName: string; lastName: string; email: string }) {
  const h = await householdByToken(args.slug, args.token)
  if (!h) return { error: 'This link isn’t valid any more. Ask your partner to send it again.' }
  if (h.link.partnerMemberId) {
    const p = await prisma.institutionMember.findUnique({ where: { id: h.link.partnerMemberId }, select: { email: true } })
    if (p?.email === args.email) return { ok: true as const, already: true }
    return { error: 'Someone already signed up with this link. Ask your partner for help.' }
  }
  const existing = await prisma.institutionMember.findFirst({ where: { institutionId: h.inst.id, email: args.email }, select: { id: true } })
  if (existing?.id === h.link.inviterMemberId) return { error: 'This is your own link. Send it to your partner.' }
  const memberId =
    existing?.id ??
    (
      await prisma.institutionMember.create({
        data: { institutionId: h.inst.id, email: args.email, firstName: args.firstName || null, lastName: args.lastName || null, affiliation: 'PARTICIPANT', matchMethod: 'MANUAL', ...selfJoinFields(h.inst.orgType, 'household') },
        select: { id: true },
      })
    ).id
  const taken = await prisma.householdLink.findUnique({ where: { partnerMemberId: memberId }, select: { id: true } })
  if (taken) return { error: 'You’re already in a household here.' }
  await prisma.householdLink.update({ where: { id: h.link.id }, data: { partnerMemberId: memberId } })
  return { ok: true as const, already: false, institutionId: h.inst.id }
}

/** Called when a member finishes joining: if they came in on a partner's link, the household is complete. */
export async function markPartnerJoined(memberId: string): Promise<{ institutionId: string } | null> {
  try {
    const r = await prisma.householdLink.updateMany({ where: { partnerMemberId: memberId, joinedAt: null }, data: { joinedAt: new Date() } })
    if (!r.count) return null
    const link = await prisma.householdLink.findUnique({ where: { partnerMemberId: memberId }, select: { institutionId: true } })
    return link
  } catch {
    return null
  }
}

/** The organization's count: participants, households, and partners who joined. */
export async function householdTotals(institutionId: string) {
  const participants = await prisma.institutionMember.count({ where: { institutionId, affiliation: 'PARTICIPANT', status: { not: 'OPTED_OUT' } } })
  let partners = 0
  try {
    partners = await prisma.householdLink.count({ where: { institutionId, joinedAt: { not: null } } })
  } catch {
    partners = 0
  }
  return { participants, partners, households: householdCount(participants, partners) }
}
