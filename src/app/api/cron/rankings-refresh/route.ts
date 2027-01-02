import { NextResponse, type NextRequest } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { buildRankings, type BuildResult } from '@/lib/rankings/build'
import { healRankingIndex } from '@/lib/rankings/heal'
import { staleGroups } from '@/lib/rankings/method-version'
import { readRankingMethods } from '@/lib/rankings/store'
import { buildRelocatePlaces, relocateSnapshotStale } from '@/lib/relocate/build'

export const maxDuration = 800

// Hourly: rebuilds the groups of ranking lists whose stored lists were built with an older method (method-version.ts), so a
// change to how a list is built reaches the site within the hour instead of at the next monthly run. Most hours nothing is
// stale and it reads one small row. A group is started only while there is time left for it (the slowest takes ~5 minutes).
// 7 minutes, not 9: a group started at 9 minutes ran past the 800 s function limit and was cut off before recording its method, so it
// stayed stale and every hour rebuilt it again with its whole-board reads (six cut-off runs on the night of 2026-11-17, part of
// #44 and #52-#58 by database time in that week's statement stats). 7 + 5 minutes ends before 800 s.
const BUDGET_MS = 7 * 60_000

export const GET = withCronRun('rankings-refresh', async (_request: NextRequest) => {
  const started = Date.now()
  const stale = staleGroups(await readRankingMethods())
  const results: BuildResult[] = []
  const failed: string[] = []
  for (const g of stale) {
    if (Date.now() - started > BUDGET_MS) break
    try {
      results.push(await buildRankings(g))
    } catch (e) {
      console.error('rankings-refresh: group failed', g, e)
      failed.push(g)
    }
  }
  // The cities-that-pay-you-to-move snapshot, when it is missing or built with an older method (src/lib/relocate/build.ts): about
  // 3 MB of reads, once after a method change; most hours this is one read of a short text field.
  let relocate: Awaited<ReturnType<typeof buildRelocatePlaces>> | null = null
  if (Date.now() - started <= BUDGET_MS) {
    try {
      if (await relocateSnapshotStale()) relocate = await buildRelocatePlaces()
    } catch (e) {
      console.error('rankings-refresh: relocate snapshot failed', e)
      failed.push('relocate')
    }
  }
  // Stored editions the index lost go back in (heal.ts). Reads the editions' keys only (~60 KB) when nothing is missing.
  let healed: Awaited<ReturnType<typeof healRankingIndex>> | null = null
  if (Date.now() - started <= BUDGET_MS) {
    try {
      healed = await healRankingIndex()
    } catch (e) {
      console.error('rankings-refresh: index check failed', e)
      failed.push('index')
    }
  }
  return NextResponse.json({ stale, results, relocate, healed, failed }, { status: failed.length ? 500 : 200 })
})
