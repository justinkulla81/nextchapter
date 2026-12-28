import 'server-only'
import { createHmac } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isRegionalProgramOrg } from './program-org-types'
import { regionForOrg } from './region-org'
import { REGIONS } from './regions'

// The referral tag behind "Know someone who'd move back?" (./referral-share.ts): an HMAC of the sharer's lower-case email, so a
// link names nobody, the same person always has the same tag, and nothing new is stored about the sharer. Null when no signing secret
// is set (the share link then carries no tag and nobody is credited).

function secret(): string | null {
  return process.env.MAILING_UNSUBSCRIBE_SECRET || process.env.CRON_SECRET || null
}

export function referralTag(email: string | null | undefined, key = secret()): string | null {
  const e = (email ?? '').trim().toLowerCase()
  if (!e || !key) return null
  return createHmac('sha256', key).update(`ref:${e}`).digest('base64url').slice(0, 12)
}

/**
 * How many different people signed up through this person's links. One indexed read (HomepageLead.referredBy), at most 1,000 narrow
 * rows (the email only). Null on any error, so the line is left out rather than wrong.
 */
export async function friendsJoined(email: string | null | undefined): Promise<number | null> {
  const tag = referralTag(email)
  if (!tag) return null
  try {
    const rows = await prisma.homepageLead.findMany({ where: { referredBy: tag }, select: { email: true }, distinct: ['email'], take: 1000 })
    return rows.length
  } catch {
    return null
  }
}

/**
 * The region a signed-in member can share: the first regional organization (an economic development group or a chamber with a region
 * board) they belong to, with their tag and how many friends joined. Null when they belong to none. Reads at most 5 of their own
 * membership rows (with the organization's type, slug and settings) and the count above.
 */
export async function memberShareRegion(candidateId: string, email: string | null | undefined) {
  const rows = await prisma.institutionMember
    .findMany({ where: { candidateId, status: { not: 'OPTED_OUT' } }, take: 5, select: { institution: { select: { slug: true, orgType: true, enabledFeatures: true } } } })
    .catch(() => [])
  for (const r of rows) {
    if (!isRegionalProgramOrg(r.institution.orgType)) continue
    const region = REGIONS.find((x) => x.ownerSlug === r.institution.slug) ?? regionForOrg(r.institution.enabledFeatures)
    if (!region) continue
    const tag = referralTag(email)
    return { region: region.slug, regionName: region.name, tag, friends: tag ? await friendsJoined(email) : null }
  }
  return null
}
