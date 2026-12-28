import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncBrightspace } from '@/lib/higher-ed/brightspace/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Brightspace sync (src/lib/higher-ed/brightspace/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its chosen role (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('brightspace-sync', async () => {
  const connections = await prisma.institutionBrightspaceConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncBrightspace(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('brightspace-sync', 'he_brightspace_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
