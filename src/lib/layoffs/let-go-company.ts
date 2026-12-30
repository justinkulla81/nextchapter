import 'server-only'
import { prisma } from '@/lib/prisma'
import { canonicalFromEmployerSlug } from '@/lib/seo/employer-slug'
import { normalizeOrgName } from '@/lib/text/org-name-match'

/** Names our records hold in the wrong case. */
const SPELLING: Record<string, string> = { 'at&t': 'AT&T', ubs: 'UBS', hp: 'HP', pnc: 'PNC', tiktok: 'TikTok', 'cisco systems': 'Cisco', 'home depot': 'Home Depot', carters: 'Carter’s' }

/**
 * The company a link names (/after-a-layoff?company=oracle), by the name we hold for it, never the text of the link; null when we do
 * not hold it. One row by its unique key.
 */
export async function companyFromLink(slug: string): Promise<{ name: string; key: string } | null> {
  const key = normalizeOrgName(canonicalFromEmployerSlug(slug.slice(0, 80)))
  if (key.length < 2) return null
  const c = await prisma.company.findUnique({ where: { canonicalNameNormalized: key }, select: { name: true } })
  return c ? { key, name: SPELLING[key] ?? c.name.replace(/,?\s+(inc|llc|corp|corporation|ltd)\.?$/i, '') } : null
}
