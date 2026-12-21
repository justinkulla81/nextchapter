import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { memoTtl, sharedLoad } from '@/lib/db/heavy'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'

// The newest live public jobs in one city, optionally in one job family (the first two digits of the posting's occupation code), for the
// "Louisville vs <city>" pages and the event pages. Narrow columns only (no posting text): `limit` rows of ~150 B, read through the
// place index (state, city, lastVerifiedAt). Shared six hours across instances (sharedLoad) and held 30 minutes per instance, so
// about 4 reads a day per city and family: 12 cities and families × 4 × 12 rows × 150 B, well under 0.01 GB a day.

export interface CityJob { id: string; title: string; company: string; payMin: number | null; payMax: number | null; payPeriod: string | null }

async function load(state: string, city: string, soc: string | null, limit: number): Promise<CityJob[]> {
  const family = soc ? Prisma.sql`AND regexp_replace(coalesce("socCode", ''), '\\D', '', 'g') LIKE ${`${soc}%`}` : Prisma.empty
  const rows = await prisma.$queryRaw<{ id: string; title: string; company: string; min: number | null; max: number | null; period: string | null }[]>`
    SELECT id, title, "companyName" AS company, "salaryMin" AS min, "salaryMax" AS max, "payPeriod" AS period
    FROM "ExclusiveJobPosting"
    WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}
      AND "locationState" = ${state} AND lower("locationCity") = ${city.toLowerCase()} ${family}
    ORDER BY "lastVerifiedAt" DESC NULLS LAST, id
    LIMIT ${limit}`
  return rows.map((r) => ({ id: r.id, title: r.title, company: r.company, payMin: r.min == null ? null : Number(r.min), payMax: r.max == null ? null : Number(r.max), payPeriod: r.period }))
}

export const cityJobs = memoTtl(
  30 * 60_000,
  (state: string, city: string, soc: string | null, limit: number) => `${state}|${city.toLowerCase()}|${soc ?? ''}|${limit}`,
  (state: string, city: string, soc: string | null, limit: number): Promise<CityJob[]> =>
    sharedLoad(`city-jobs:v1:${state}|${city.toLowerCase()}|${soc ?? ''}|${limit}`, 6 * 3600, () => load(state, city, soc, limit)).catch(() => []),
)

/** "$95k–$120k a year", "$32–$40 an hour", or null. */
export function payText(j: Pick<CityJob, 'payMin' | 'payMax' | 'payPeriod'>): string | null {
  const { payMin: min, payMax: max, payPeriod: period } = j
  if (!min || (period !== 'year' && period !== 'hour')) return null
  const f = (n: number) => (period === 'hour' ? `$${n.toFixed(n % 1 ? 2 : 0)}` : `$${Math.round(n / 1000)}k`)
  return `${f(min)}${max && max > min ? `–${f(max)}` : ''} ${period === 'hour' ? 'an hour' : 'a year'}`
}
