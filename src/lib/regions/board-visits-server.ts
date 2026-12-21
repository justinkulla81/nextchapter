import 'server-only'
import { createHash } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { getClientIp } from '@/lib/http/client-ip'

// Board visitors (src/lib/regions/board-visits.ts): one upsert per counted visit into one row per region, day and source, and the
// report's read of a period's rows. Writes nothing about the visitor. Fail-soft until prisma/manual/2026-12-21-board-visit-day.sql
// has run (the report shows "not counted yet").
//
// Data use: a write is one ~100 B upsert, no read. The report reads at most (days in the period × sources) narrow rows, grouped by
// source in the database (a quarter: ~92 × ~15 ≈ 1,400 rows scanned, ~15 rows × ~40 B returned).

/**
 * A second guard behind the browser's once-a-session rule: at most a few counts per network, region and day on each server
 * instance, held in memory (no database read). A reload loop or a script cannot run the count up.
 */
const PER_NETWORK_A_DAY = 5
const seen = new Map<string, number>()
let seenDay = ''

function allowed(key: string, day: string): boolean {
  if (day !== seenDay || seen.size > 50_000) {
    seen.clear()
    seenDay = day
  }
  const h = createHash('sha256').update(key).digest('hex').slice(0, 24)
  const n = seen.get(h) ?? 0
  if (n >= PER_NETWORK_A_DAY) return false
  seen.set(h, n + 1)
  return true
}

/** Counts one visit to a region's board from a source. Fails soft (false). */
export async function recordBoardVisit(regionSlug: string, source: string, now = new Date()): Promise<boolean> {
  try {
    const day = now.toISOString().slice(0, 10)
    const ip = (await getClientIp()) ?? 'none'
    if (!allowed(`${ip}|${regionSlug}`, day)) return false
    await prisma.$executeRaw`
      INSERT INTO "BoardVisitDay" ("regionSlug", day, source, visits) VALUES (${regionSlug}, ${day}::date, ${source}, 1)
      ON CONFLICT ("regionSlug", day, source) DO UPDATE SET visits = "BoardVisitDay".visits + 1`
    return true
  } catch {
    return false
  }
}

/** A region board's visitors in a period, by source; null before the table exists or on a failed read. */
export async function loadBoardVisitors(regionSlug: string, from: Date, to: Date): Promise<{ source: string; visits: number }[] | null> {
  const rows = await prisma.$queryRaw<{ source: string; n: bigint }[]>`
    select source, sum(visits) as n from "BoardVisitDay"
    where "regionSlug" = ${regionSlug} and day >= ${from.toISOString().slice(0, 10)}::date and day < ${to.toISOString().slice(0, 10)}::date
    group by source`.catch(() => null)
  return rows ? rows.map((r) => ({ source: r.source, visits: Number(r.n) })) : null
}
