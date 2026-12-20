import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

// The rows of ExclusiveJobPosting whose facts changed since a given moment ("factsChangedAt", stamped by a trigger only when a column the
// nightly whole-table readers use changes: prisma/manual/2026-12-20_job_facts_changed_at.sql). The market-size counts, the board search's
// facts and the job occupations each read the whole table (block range by block range) once or twice a day: ~2.7M rows and ~0.6 GB a day
// on 2026-12-19, for a table where ~14k jobs are added and ~52k closed a day. Each now carries its last result forward and reads only the
// rows changed since, and reads the whole table again once a week (FACTS_FULL_READ_MS), which also drops the odd hard-deleted row.

/** Changed rows are read from this long before the base was read, so a write that committed late (a long import) is not missed. */
export const FACTS_DELTA_OVERLAP_MS = 10 * 60_000
/** How long a result may be carried forward on changed rows alone before the whole table is read again. */
export const FACTS_FULL_READ_MS = 7 * 24 * 60 * 60_000
/** More changed rows than this and the whole table is read instead (a re-import or a backfill): the delta would not be much smaller. */
export const FACTS_DELTA_MAX_ROWS = 250_000

/** Where a carried-forward read starts: `baseAt` (when the base was read, ms) less the overlap. */
export const factsSince = (baseAt: number): Date => new Date(baseAt - FACTS_DELTA_OVERLAP_MS)

/** Whether a base whose last whole read was at `fullAt` (ms) may still be carried forward at `now`. */
export const canCarryForward = (fullAt: number, now = Date.now()): boolean => now - fullAt < FACTS_FULL_READ_MS

/** The SQL condition for the rows changed since `since`. */
export const factsChangedSince = (since: Date): Prisma.Sql => Prisma.sql`"factsChangedAt" > ${since}`

/**
 * Every job id whose facts changed since `since`, whatever it is now (a job that closed leaves the carried result). Null when the
 * column is not there yet or unreadable, or when more than `max` changed: the caller reads the whole table. ~26 B a row.
 */
export async function changedJobIds(since: Date, max = FACTS_DELTA_MAX_ROWS): Promise<Set<string> | null> {
  try {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ExclusiveJobPosting" WHERE ${factsChangedSince(since)} LIMIT ${max + 1}`
    if (rows.length > max) return null
    return new Set(rows.map((r) => r.id))
  } catch (error) {
    console.error('Job facts: changed rows unreadable, reading the whole table', error)
    return null
  }
}

/**
 * The ids to take out of a carried result: every changed id, and every id among the fresh rows (a job that changed between the read of
 * the changed ids and the read of the rows is in the second only). Pure.
 */
export function idsToReplace(changed: ReadonlySet<string>, fresh: readonly { id: string }[]): Set<string> {
  const out = new Set(changed)
  for (const r of fresh) out.add(r.id)
  return out
}

/**
 * A carried-forward result's rows: the base's rows less every changed id, then the changed rows as they are now (`fresh`, already
 * filtered to the ones that still belong). `keep` drops base rows that left by the clock alone (out of a date window). Pure.
 */
export function carryForward<T extends { id: string }>(base: Iterable<T>, changed: ReadonlySet<string>, fresh: readonly T[], keep: (row: T) => boolean = () => true): T[] {
  const replace = idsToReplace(changed, fresh)
  const out: T[] = []
  for (const r of base) if (!replace.has(r.id) && keep(r)) out.push(r)
  for (const r of fresh) out.push(r)
  return out
}
