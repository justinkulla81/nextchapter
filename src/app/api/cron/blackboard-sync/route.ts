import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncBlackboard } from '@/lib/higher-ed/blackboard/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Blackboard Learn role sync (src/lib/higher-ed/blackboard/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its role (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('blackboard-sync', async () => {
  const connections = await prisma.institutionBlackboardConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncBlackboard(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('blackboard-sync', 'he_blackboard_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, partial: !!r.partial, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
