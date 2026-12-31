import 'server-only'
import { prisma } from '@/lib/prisma'
import { INDUSTRY_GROUP_SIZE, resolveCompanyIndustry, resolveIndustryGroup } from '@/lib/market/company-industry'

// Fills in the industry of companies that have none, a bounded amount per run.
//
// One AI call per 20 companies (resolveIndustryGroup), then one call each for the ones it
// could not place (resolveCompanyIndustry): about $0.001 a company, against $0.003 when
// every company had its own call (until 2026-12-31).
//  - each company is asked at most ONCE ever — industryCheckedAt is set whether or
//    not the model could place it, so an unrecognisable name (a plant or branch
//    from a layoff filing) is not re-asked every night;
//  - at most `limit` per run, and no new call is started after `deadlineMs`, so
//    a bulk import drains over several nights instead of spiking the bill or
//    running the job out of time;
//  - busiest employers first, so the companies members actually look at get an
//    industry before the long tail.
// A failed group call (network, rate limit) leaves industryCheckedAt unset, so its
// companies are simply retried on a later run.

export interface IndustrySweepResult {
  attempted: number
  filled: number
  unrecognised: number
  errors: number
  stoppedEarly: boolean
}

export async function sweepCompanyIndustries(opts: {
  limit: number
  deadlineMs: number
  concurrency?: number
}): Promise<IndustrySweepResult> {
  const { limit, deadlineMs, concurrency = 6 } = opts
  const startedAt = Date.now()
  const todo = await prisma.company.findMany({
    where: { industry: null, industryCheckedAt: null },
    orderBy: [{ postings: { _count: 'desc' } }, { name: 'asc' }],
    select: { id: true, name: true },
    take: limit,
  })

  const result: IndustrySweepResult = { attempted: 0, filled: 0, unrecognised: 0, errors: 0, stoppedEarly: false }
  const groups = Array.from({ length: Math.ceil(todo.length / INDUSTRY_GROUP_SIZE) }, (_, i) =>
    todo.slice(i * INDUSTRY_GROUP_SIZE, (i + 1) * INDUSTRY_GROUP_SIZE)
  )
  const outOfTime = () => {
    if (Date.now() - startedAt <= deadlineMs) return false
    result.stoppedEarly = true
    return true
  }
  async function worker() {
    for (let group = groups.shift(); group; group = groups.shift()) {
      if (outOfTime()) return
      let placed: Map<string, string>
      try {
        placed = await resolveIndustryGroup(group.map((c) => c.name))
      } catch (error) {
        result.attempted += group.length
        result.errors += group.length
        console.error('industry sweep: group call failed', error)
        continue
      }
      for (const c of group) {
        if (!placed.has(c.name) && outOfTime()) return
        result.attempted += 1
        try {
          const bucket = placed.get(c.name) ?? (await resolveCompanyIndustry(c.name)).bucket
          await prisma.company.update({
            where: { id: c.id },
            data: bucket ? { industry: bucket, industryCheckedAt: new Date() } : { industryCheckedAt: new Date() },
          })
          if (bucket) result.filled += 1
          else result.unrecognised += 1
        } catch (error) {
          result.errors += 1
          console.error('industry sweep failed for', c.name, error)
        }
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  return result
}
