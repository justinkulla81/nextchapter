import 'server-only'
import { Prisma, type PrismaPromise } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * How long a member-facing or public page may wait on one database statement. The database default is 120 s
 * (it is what let one slow query hold a connection for two minutes on 2026-11-04); crons keep that long limit
 * by simply not using this helper.
 */
export const MEMBER_STATEMENT_TIMEOUT_MS = 8_000

/**
 * Runs one Prisma query (ORM call or $queryRaw) with a statement timeout that applies to that query only.
 * `set_config(..., true)` is transaction-local, so it is safe through the transaction pooler: the setting
 * never leaks onto the shared connection. Costs one extra statement; use it on the few queries that scan
 * the job board, not on every read.
 */
export async function withStatementTimeout<T>(query: PrismaPromise<T>, ms: number = MEMBER_STATEMENT_TIMEOUT_MS, opts: { noIndexScan?: boolean; customPlan?: boolean; wholeWords?: boolean } = {}): Promise<T> {
  // noIndexScan turns plain index scans off for this one statement (bitmap scans stay on), the same transaction-local way: for a query
  // whose LIMIT tempts the planner to walk an ordered index and fetch each row at random when reading the table in order is cheaper.
  // customPlan plans for the values given, not for any value: a reusable plan cannot tell a rare word from a common one.
  // wholeWords makes pg_trgm's %> true only when the whole word is in the text (its default also takes near misses): public-board.ts hasText.
  const setting = prisma.$queryRaw`SELECT set_config('statement_timeout', ${String(Math.round(ms))}, true)${opts.noIndexScan ? Prisma.sql`, set_config('enable_indexscan', 'off', true)` : Prisma.empty}${opts.customPlan ? Prisma.sql`, set_config('plan_cache_mode', 'force_custom_plan', true)` : Prisma.empty}${opts.wholeWords ? Prisma.sql`, set_config('pg_trgm.word_similarity_threshold', '1', true)` : Prisma.empty}`
  const [, result] = await prisma.$transaction([setting, query])
  return result as T
}
