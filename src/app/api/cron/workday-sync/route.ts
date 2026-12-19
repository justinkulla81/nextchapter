import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncWorkday } from '@/lib/higher-ed/workday/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Workday Student sync (src/lib/higher-ed/workday/sync.ts) for every connected college, one at a time.
// Database reads: the connection rows plus, per college, the held roster fields of the people in its report
// (~200 B each; 20k alumni ~4 MB). Well under 0.1 GB a day.
export const GET = withCronRun('workday-sync', async () => {
  const connections = await prisma.institutionWorkdayConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncWorkday(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('workday-sync', 'he_workday_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
