import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { bareHost, readBoardDomain, type BoardDomain } from './board-domain'
import { regionForOrg } from './region-org'
import type { RegionConfig } from './regions'

// Database side of an organization's board address. The setting is one key of Institution.enabledFeatures (boardDomain), written with
// jsonb_set so no other setting on the row is touched. The host lookup reads the few institutions that have a board address (one
// narrow row each; ~7 institutions in all on 2026-12-21) and is held five minutes per instance; the page itself is cached by the CDN.

export interface BoardOrg {
  id: string
  slug: string
  name: string
  logoUrl: string | null
  accentColor: string | null
  plan: string
  domain: BoardDomain
  region: RegionConfig | null
}

/** The organization a board host belongs to, only once the address is verified. */
export const orgForBoardHost = memoTtl(5 * 60_000, (host: string) => bareHost(host), async (host: string): Promise<BoardOrg | null> => {
  const h = bareHost(host)
  if (!h) return null
  const rows = await prisma.$queryRaw<{ id: string; slug: string; name: string; programBrandName: string | null; logoUrl: string | null; accentColor: string | null; plan: string; enabledFeatures: unknown }[]>`
    SELECT id, slug, name, "programBrandName", "logoUrl", "accentColor", plan, "enabledFeatures"
    FROM "Institution"
    WHERE lower("enabledFeatures"->'boardDomain'->>'host') = ${h}
    LIMIT 2`
  const r = rows[0]
  const domain = r ? readBoardDomain(r.enabledFeatures) : null
  if (!r || !domain || domain.status !== 'verified') return null
  return { id: r.id, slug: r.slug, name: r.programBrandName || r.name, logoUrl: r.logoUrl, accentColor: r.accentColor, plan: r.plan, domain, region: regionForOrg(r.enabledFeatures) }
})

/** Another organization already holds this host (any status), so it cannot be requested twice. */
export async function hostTakenByOther(institutionId: string, host: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Institution" WHERE id <> ${institutionId} AND lower("enabledFeatures"->'boardDomain'->>'host') = ${bareHost(host)} LIMIT 1`
  return rows.length > 0
}

/** Write (or with null, clear) the board-domain key alone. */
export async function writeBoardDomain(institutionId: string, domain: BoardDomain | null): Promise<void> {
  if (domain) {
    await prisma.$executeRaw`
      UPDATE "Institution" SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{boardDomain}', ${JSON.stringify(domain)}::jsonb, true), "updatedAt" = now()
      WHERE id = ${institutionId}`
  } else {
    await prisma.$executeRaw`UPDATE "Institution" SET "enabledFeatures" = "enabledFeatures" - 'boardDomain', "updatedAt" = now() WHERE id = ${institutionId}`
  }
}

export async function readBoardDomainFor(institutionId: string): Promise<{ domain: BoardDomain | null; plan: string; enabledFeatures: unknown } | null> {
  const i = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true, plan: true } })
  return i ? { domain: readBoardDomain(i.enabledFeatures), plan: i.plan, enabledFeatures: i.enabledFeatures } : null
}
