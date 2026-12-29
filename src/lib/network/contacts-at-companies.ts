import 'server-only'
import { createHash } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { sharedLoad } from '@/lib/db/heavy'
import { normalizeOrgName } from '@/lib/text/org-name-match'

/**
 * Ids of a member's contacts whose company (or inferred company) matches one of `companies`, decided in the database with the same
 * rules as the TypeScript: `strict` is normalizeOrgName equality, otherwise orgNamesMatch (prisma/manual/2026-11-17-org-norm-sql.sql).
 * The normalized names are stored columns (companyNorm, inferredCompanyNorm): normalizing on the fly took 34 s for a ~27k-contact list,
 * the stored columns ~0.1 s.
 * Pages used to read every contact (one member has ~20k) to match a few employers (2026-11-17 egress alert). Callers still apply their
 * own match to the rows they then read, so this only has to return a superset, and it returns exactly the matches.
 */
export async function contactIdsAtCompanies(
  candidateId: string,
  companies: (string | null | undefined)[],
  opts: { strict: boolean; activeWithTitle?: boolean }
): Promise<string[]> {
  const keys = [...new Set(companies.filter((c): c is string => !!c).map(normalizeOrgName).filter(Boolean))]
  if (keys.length === 0) return []
  if (!opts.strict) return looseContactIds(candidateId, keys)
  const extra = opts.activeWithTitle ? Prisma.sql`AND "removedAt" IS NULL AND title IS NOT NULL` : Prisma.empty
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "SupportNetworkContact"
    WHERE "candidateId" = ${candidateId} AND (company IS NOT NULL OR "inferredCompany" IS NOT NULL) ${extra}
      AND ("companyNorm" = ANY(${keys}::text[]) OR "inferredCompanyNorm" = ANY(${keys}::text[]))`
  return rows.map((r) => r.id)
}

const LOOSE_TTL_SEC = 6 * 3600

/**
 * The orgNamesMatch rules, over a whole list. Comparing every contact with every employer took 4-8 s for ~27k contacts and ~230 employers
 * and held up Find a job (2026-12-29), so each distinct name is tested once against all the employers together (2 s, same matches), and
 * the ids are kept for six hours. A contact added or deleted, or a new employer, changes the key; an edited employer name waits for it.
 */
async function looseContactIds(candidateId: string, keys: string[]): Promise<string[]> {
  const sorted = [...keys].sort()
  const list = await prisma.supportNetworkContact.aggregate({ where: { candidateId }, _count: { _all: true }, _max: { createdAt: true } })
  if (list._count._all === 0) return []
  const stamp = createHash('sha256').update(JSON.stringify([sorted, list._count._all, list._max.createdAt])).digest('hex').slice(0, 24)
  return sharedLoad(`contacts-at-companies-v1:${candidateId}:${stamp}`, LOOSE_TTL_SEC, () => matchLoosely(candidateId, sorted), { reviveDates: false })
}

/** What each contact's employer name is tested against. Normalized names hold only a-z, 0-9, & and spaces, so they are safe in a pattern. */
export function looseTargets(keys: string[]): { squashed: string[]; pattern: string } {
  return {
    squashed: keys.map((k) => k.replace(/\s+/g, '')).filter((k) => k.length >= 4),
    pattern: keys.filter((k) => k.length >= 4).join('|'),
  }
}

async function matchLoosely(candidateId: string, keys: string[]): Promise<string[]> {
  const { squashed, pattern } = looseTargets(keys)
  // An empty pattern would match every name.
  const contains = pattern ? Prisma.sql`OR (length(v) >= 4 AND (strpos(${pattern}::text, v) > 0 OR v ~ ${pattern}::text))` : Prisma.empty
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH mine AS MATERIALIZED (
      SELECT id, "companyNorm" a, "inferredCompanyNorm" b FROM "SupportNetworkContact"
      WHERE "candidateId" = ${candidateId} AND (company IS NOT NULL OR "inferredCompany" IS NOT NULL)
    ), names AS MATERIALIZED (
      SELECT a v FROM mine WHERE a <> '' UNION SELECT b FROM mine WHERE b <> ''
    ), hit AS MATERIALIZED (
      SELECT v FROM names WHERE v = ANY(${keys}::text[]) OR replace(v, ' ', '') = ANY(${squashed}::text[]) ${contains}
    )
    SELECT id FROM mine WHERE a IN (SELECT v FROM hit) OR b IN (SELECT v FROM hit)`
  return rows.map((r) => r.id)
}
