import 'server-only'
import { Prisma } from '@prisma/client'
import { headers } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { heavy, memoTtl } from '@/lib/db/heavy'
import { findTopEmployer } from '@/lib/companies/top-employers'
import { canonicalFromEmployerSlug, employerSlug } from '@/lib/seo/employer-slug'
import { ALL_STATE_CODES, stateName } from '@/lib/seo/states'
import { bucketFromIndustryText, industryRawValues } from '@/lib/seo/topics'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { FASHION, FASHION_COMPANIES } from '@/lib/layoffs/let-go-fashion'
import { chooseEmployers, shownName, SHOWN, type CompanySuggestion, type EmployerRow, type LetGoState } from '@/lib/layoffs/let-go-types'

const HOUR = 3600_000

type Pool = { total: number; inState: number; rows: EmployerRow[] }

// At most 80 narrow rows (~100 B each) per industry and state, held for 6 hours.
const pool = memoTtl(6 * HOUR, (industry: string, state: string) => `${industry}|${state}`, (industry: string, state: string): Promise<Pool> => heavy(async () => {
  const inLine = industry === FASHION ? Prisma.sql`c."canonicalNameNormalized" = ANY(${[...FASHION_COMPANIES]})` : Prisma.sql`p.industry = ANY(${industryRawValues(industry)})`
  // Clothing brands are filed under consumer goods, so they are kept out of the list for people from food and household companies.
  const notInLine = industry === 'Consumer Packaged Goods' ? Prisma.sql`AND NOT (c."canonicalNameNormalized" = ANY(${[...FASHION_COMPANIES]}))` : Prisma.empty
  const rows = await prisma.$queryRaw<(EmployerRow & { total: number; inState: number })[]>`
    SELECT c.name, c."canonicalNameNormalized" AS cn, c.id, p."openNow", (${state} = ANY(p.states)) AS here,
      (p."warnFilings12mo" > 0 OR p."layoffNews12mo" > 0) AS "laidOff",
      (count(*) OVER ())::int AS total, (count(*) FILTER (WHERE ${state} = ANY(p.states)) OVER ())::int AS "inState"
    FROM "CompanyHiringProfile" p JOIN "Company" c ON c.id = p."companyId"
    WHERE ${inLine} ${notInLine} AND p."openNow" >= 25
    ORDER BY here DESC, p."openNow" DESC LIMIT 80`
  return { total: rows[0]?.total ?? 0, inState: rows[0]?.inState ?? 0, rows }
}))

type Match = { id: string; name: string; cn: string; industry: string | null }

// Names that start with what was typed, the busiest employers first. Reads the Company names in the database (about 0.3 s) and returns
// at most 6 rows; the same letters are not looked up twice in an hour.
const byPrefix = memoTtl(HOUR, (term: string) => term, (term: string): Promise<Match[]> => heavy(() => prisma.$queryRaw<Match[]>`
  SELECT c.id, c.name, c."canonicalNameNormalized" AS cn, p.industry
  FROM "Company" c JOIN "CompanyHiringProfile" p ON p."companyId" = c.id
  WHERE c."canonicalNameNormalized" LIKE ${`${term}%`} AND p.industry IS NOT NULL
  ORDER BY (c."canonicalNameNormalized" = ${term}) DESC, p."totalSeen" DESC LIMIT 6`))

export async function suggestCompanies(typed: string): Promise<CompanySuggestion[]> {
  const term = normalizeOrgName(typed.slice(0, 60))
  if (term.length < 2) return []
  return (await byPrefix(term)).map((c) => ({ slug: employerSlug(c.cn, c.id), name: shownName(c.name, c.cn) }))
}

async function findCompany(typed: string): Promise<Match | null> {
  const term = normalizeOrgName(canonicalFromEmployerSlug(typed.slice(0, 80)))
  if (term.length < 2) return null
  const exact = await prisma.company.findUnique({ where: { canonicalNameNormalized: term }, select: { id: true, name: true, canonicalNameNormalized: true, hiringProfile: { select: { industry: true } } } })
  if (exact?.hiringProfile?.industry) return { id: exact.id, name: exact.name, cn: exact.canonicalNameNormalized, industry: exact.hiringProfile.industry }
  return (await byPrefix(term)).find((c) => c.cn.startsWith(`${term} `)) ?? null
}

/** Who is hiring in the line of work of the company that let them go (or a line of work they picked). */
export async function letGoFrom(input: { company?: string; industry?: string }): Promise<LetGoState> {
  const typed = (input.company ?? '').trim().slice(0, 80)
  const company = input.industry ? null : await findCompany(typed)
  const fashion = input.industry === FASHION || (company !== null && FASHION_COMPANIES.has(company.cn))
  const industry = fashion ? FASHION : bucketFromIndustryText(input.industry || company?.industry)
  if (!industry) return { status: 'unknown', typed }
  const h = await headers()
  const region = h.get('x-vercel-ip-country') === 'US' ? (h.get('x-vercel-ip-country-region') ?? '').toUpperCase() : ''
  const state = ALL_STATE_CODES.includes(region) ? region : ''
  const p = await pool(industry, state)
  const local = p.inState >= SHOWN * 2
  const employers = chooseEmployers(local ? p.rows : p.rows.map((r) => ({ ...r, here: false })), company?.cn ?? null, (n) => findTopEmployer(n) !== null)
  if (employers.length === 0) return { status: 'unknown', typed }
  return {
    status: 'found',
    company: company ? { slug: employerSlug(company.cn, company.id), name: shownName(company.name, company.cn) } : null,
    industry,
    stateName: local ? stateName(state) : null,
    total: local ? p.inState : p.total,
    employers: employers.map((e) => ({ name: shownName(e.name, e.cn), href: `/employers/${employerSlug(e.cn, e.id)}`, openNow: e.openNow })),
  }
}
