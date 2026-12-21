import { AsyncLocalStorage } from 'node:async_hooks'

// The AI cost of one cron or job run. withCronRun (src/lib/cron/run.ts) runs each job inside withAiRun; every model call
// settled inside it (user-scope.ts settleAiCall) adds its cost here, so the run knows what it spent when it finishes. A run
// that spends past EXPENSIVE_RUN_USD (watch-rules.ts) leaves an `ai_expensive_run` event that the hourly ai-spend-watch emails.
// Model calls made in a run outside any named scope are counted under the feature `cron:<job>` (user-scope.ts
// defaultSystemScope), so the ledger says which job made them instead of "system".
// No database, no imports beyond node: cheap to load into every cron route.

export interface AiRun {
  job: string
  costUsd: number
  calls: number
}

const runs = new AsyncLocalStorage<AiRun>()

/** Run fn as one job run, counting the AI cost of every model call settled inside it. */
export function withAiRun<T>(job: string, fn: (run: AiRun) => Promise<T>): Promise<T> {
  const run: AiRun = { job, costUsd: 0, calls: 0 }
  return runs.run(run, () => fn(run))
}

/** The job run the current code is inside, if any. */
export const currentAiRun = (): AiRun | undefined => runs.getStore()

/** Add a settled call's cost to the current run (a no-op outside a run). */
export function addRunCost(usd: number): void {
  const run = runs.getStore()
  if (!run || !Number.isFinite(usd)) return
  run.costUsd += usd
  run.calls += 1
}
