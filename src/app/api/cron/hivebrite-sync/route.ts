import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncHivebrite } from '@/lib/higher-ed/hivebrite/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Hivebrite sync (src/lib/higher-ed/hivebrite/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people read (~200 B each; at most ~7,500 a run while a first read runs, then only the changed profiles).
export const GET = withCronRun('hivebrite-sync', async () => {
  const connections = await prisma.institutionHivebriteConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    // The colleges share the run's time; a pass that runs out of time carries on the next night.
    const r = await syncHivebrite(c.institutionId, { budgetMs: Math.max(30_000, Math.floor(230_000 / connections.length)) })
    results[c.institutionId] = r
    captureServerEvent('hivebrite-sync', 'he_hivebrite_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, done: r.done, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
