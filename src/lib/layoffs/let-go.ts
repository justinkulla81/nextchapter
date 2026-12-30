import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { heavy, memoTtl } from '@/lib/db/heavy'
import { searchPublicBoardCached } from '@/lib/jobs/public-board'
import { canonicalFromEmployerSlug, employerSlug } from '@/lib/seo/employer-slug'
import { bucketFromIndustryText, industryRawValues } from '@/lib/seo/topics'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { FASHION, FASHION_COMPANIES } from '@/lib/layoffs/let-go-fashion'
import { employersLike, MIN_ALIKE, shownName, type CompanySuggestion, type EmployerRow, type LetGoState } from '@/lib/layoffs/let-go-types'

const HOUR = 3600_000

// The 80 employers with the most open jobs in a line of work (~50 B a row), held for 6 hours.
const pool = memoTtl(6 * HOUR, (industry: string) => industry, (industry: string): Promise<EmployerRow[]> => heavy(() => {
  const inLine = industry === FASHION ? Prisma.sql`c."canonicalNameNormalized" = ANY(${[...FASHION_COMPANIES]})` : Prisma.sql`p.industry = ANY(${industryRawValues(industry)})`
  // Clothing brands are filed under consumer goods, so they are kept out of the list for people from food and household companies.
  const notInLine = industry === 'Consumer Packaged Goods' ? Prisma.sql`AND NOT (c."canonicalNameNormalized" = ANY(${[...FASHION_COMPANIES]}))` : Prisma.empty
  return prisma.$queryRaw<EmployerRow[]>`
    SELECT c.name, c."canonicalNameNormalized" AS cn
    FROM "CompanyHiringProfile" p JOIN "Company" c ON c.id = p."companyId"
    WHERE ${inLine} ${notInLine} AND p."openNow" >= 25
    ORDER BY p."openNow" DESC LIMIT 80`
}))

type Match = { id: string; name: string; cn: string; industry: string | null }

// Names that start with what was typed, the busiest employers first. Reads the Company names in the database (about 0.3 s) and returns
// at most 6 rows; the same letters are not looked up twice in an hour.
const byPrefix = memoTtl(HOUR, (term: string) => term, (term: string): Promise<Match[]> => heavy(() => prisma.$queryRaw<Match[]>`
  SELECT c.id, c.name, c."canonicalNameNormalized" AS cn, p.industry
  FROM "Company" c JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
  WHERE c."canonicalNameNormalized" LIKE ${`${term}%`} AND p.industry IS NOT NULL
  ORDER BY (c."canonicalNameNormalized" = ${term}) DESC, p."totalSeen" DESC LIMIT 6`))

const suggestion = (c: Match): CompanySuggestion => ({ slug: employerSlug(c.cn, c.id), name: shownName(c.name, c.cn) })

export async function suggestCompanies(typed: string): Promise<CompanySuggestion[]> {
  const term = normalizeOrgName(typed.slice(0, 60))
  if (term.length < 2) return []
  return (await byPrefix(term)).map(suggestion)
}

async function findCompany(typed: string): Promise<Match | null> {
  const term = normalizeOrgName(canonicalFromEmployerSlug(typed.slice(0, 80)))
  if (term.length < 2) return null
  const exact = await prisma.company.findUnique({ where: { canonicalNameNormalized: term }, select: { id: true, name: true, canonicalNameNormalized: true, hiringProfile: { select: { industry: true } } } })
  if (exact?.hiringProfile?.industry) return { id: exact.id, name: exact.name, cn: exact.canonicalNameNormalized, industry: exact.hiringProfile.industry }
  return (await byPrefix(term)).find((c) => c.cn.startsWith(`${term} `)) ?? null
}

/** The company a link or a visitor names, by the name we hold for it; null when we do not hold it. */
export async function companyNamed(typed: string): Promise<CompanySuggestion | null> {
  const c = await findCompany(typed)
  return c ? suggestion(c) : null
}

/** The company and the employers in its line of work that are hiring, for "companies like Amazon". Null when we cannot place it. */
export async function companiesLike(typed: string): Promise<{ company: CompanySuggestion; employers: string[] } | null> {
  const c = await findCompany(typed)
  const industry = c && (FASHION_COMPANIES.has(c.cn) ? FASHION : bucketFromIndustryText(c.industry))
  if (!c || !industry) return null
  const employers = employersLike(await pool(industry), c.cn)
  return employers.length ? { company: suggestion(c), employers } : null
}

/**
 * How many jobs with their title are open at companies like the one that let them go; at every company when we do not know theirs or
 * too few match. The same cached search /jobs runs next, so the page they land on does not read the board again.
 */
export async function jobsAfter(input: { company: string; title: string }): Promise<LetGoState> {
  const search = { q: input.title, loc: '', remote: false }
  const like = await companiesLike(input.company).catch(() => null)
  if (like) {
    const near = await searchPublicBoardCached({ ...search, companies: like.employers }).catch(() => null)
    if (near && near.total >= MIN_ALIKE) return { status: 'found', title: input.title, company: like.company, total: near.total, totalCapped: !!near.totalCapped }
  }
  const all = await searchPublicBoardCached(search).catch(() => null)
  return { status: 'found', title: input.title, company: null, total: all?.total ?? null, totalCapped: !!all?.totalCapped }
}
