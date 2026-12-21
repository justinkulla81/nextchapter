import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { CRUCIBLE_QA_POOL, type CrucibleVariantKey } from './variants'
import { CLEAN_SCENARIOS } from './scenarios/clean'
import { INDUSTRY_SCENARIOS } from './scenarios/industries'
import { judgeLibrary, RECENT_DAYS, type ScenarioCounts } from './library-rules'
import type { CrucibleTierKey } from './scoring-types'

// The scenario library's data (Phase 4): every judged answer is logged, the Monday nen-weekly cron measures each scenario and
// retires leaks, and the test skips retired scenarios. Reads are aggregates (one row per scenario, ~70 rows), never answer rows.

export async function recordScenarioAnswer(a: { scenarioId: string | null; sessionId: string; source: 'test' | 'weekly'; tier: CrucibleTierKey; caughtDefect: boolean; passed: boolean }) {
  if (!a.scenarioId) return
  await prisma.crucibleScenarioAnswer
    .create({ data: { scenarioId: a.scenarioId, sessionId: a.sessionId, source: a.source, tier: a.tier, caughtDefect: a.caughtDefect, passed: a.passed } })
    .catch((e) => console.error('nen scenario answer not logged:', e instanceof Error ? e.message : e))
}

// Retired ids, held per instance for an hour (a handful of rows at most). Fails open: a read error serves everything.
export const retiredScenarioIds = memoTtl(60 * 60 * 1000, () => 'retired', async (): Promise<string[]> => {
  const rows = await prisma.crucibleScenarioStatus.findMany({ where: { retiredAt: { not: null } }, select: { scenarioId: true }, take: 500 })
  return rows.map((r) => r.scenarioId)
})

export async function safeRetiredScenarioIds(): Promise<string[]> {
  return retiredScenarioIds().catch(() => [])
}

function livePools(): { live: Map<string, string[]>; poolOf: Map<string, string | null> } {
  const live = new Map<string, string[]>()
  const poolOf = new Map<string, string | null>()
  for (const v of Object.keys(CRUCIBLE_QA_POOL) as CrucibleVariantKey[]) {
    for (const t of ['EASY', 'MEDIUM', 'HARD'] as CrucibleTierKey[]) {
      const key = `${v}:${t}`
      live.set(key, CRUCIBLE_QA_POOL[v][t].map((s) => s.id))
      for (const s of CRUCIBLE_QA_POOL[v][t]) poolOf.set(s.id, key)
    }
  }
  for (const s of INDUSTRY_SCENARIOS) poolOf.set(s.id, null)
  // Clean scenarios sit beside a pool, not in it, so retiring one never thins a pool.
  for (const s of CLEAN_SCENARIOS) poolOf.set(s.id, null)
  return { live, poolOf }
}

// Monday: measure every scenario with answers and retire the ones that leaked. Two grouped reads and one upsert per scenario answered.
export async function refreshScenarioLibrary(now = new Date()): Promise<{ measured: number; retired: string[] }> {
  const since = new Date(now.getTime() - RECENT_DAYS * 24 * 60 * 60 * 1000)
  const [all, allSolved, recent, recentSolved, statuses] = await Promise.all([
    prisma.crucibleScenarioAnswer.groupBy({ by: ['scenarioId'], _count: { _all: true } }),
    prisma.crucibleScenarioAnswer.groupBy({ by: ['scenarioId'], where: { caughtDefect: true }, _count: { _all: true } }),
    prisma.crucibleScenarioAnswer.groupBy({ by: ['scenarioId'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.crucibleScenarioAnswer.groupBy({ by: ['scenarioId'], where: { createdAt: { gte: since }, caughtDefect: true }, _count: { _all: true } }),
    prisma.crucibleScenarioStatus.findMany({ where: { retiredAt: { not: null } }, select: { scenarioId: true }, take: 500 }),
  ])
  const n = (rows: { scenarioId: string; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.scenarioId, r._count._all]))
  const [a, as, r, rs] = [n(all), n(allSolved), n(recent), n(recentSolved)]
  const { live, poolOf } = livePools()
  const counts: ScenarioCounts[] = [...a.keys()]
    .filter((id) => poolOf.has(id))
    .map((id) => ({ scenarioId: id, pool: poolOf.get(id) ?? null, answers: a.get(id) ?? 0, solved: as.get(id) ?? 0, recentAnswers: r.get(id) ?? 0, recentSolved: rs.get(id) ?? 0 }))
  const verdicts = judgeLibrary(counts, live, new Set(statuses.map((s) => s.scenarioId)))
  const retired: string[] = []
  for (const v of verdicts) {
    const measured = { answers: v.answers, solveRate: v.solveRate, recentAnswers: v.recentAnswers, recentSolveRate: v.recentSolveRate, measuredAt: now }
    await prisma.crucibleScenarioStatus.upsert({
      where: { scenarioId: v.scenarioId },
      create: { scenarioId: v.scenarioId, ...measured, ...(v.retire ? { retiredAt: now, retiredReason: v.reason } : {}) },
      update: { ...measured, ...(v.retire ? { retiredAt: now, retiredReason: v.reason } : {}) },
    })
    if (v.retire) retired.push(v.scenarioId)
  }
  return { measured: verdicts.length, retired }
}
