import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncDataverse } from '@/lib/higher-ed/dataverse/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Reach / Raise (Dynamics 365) sync (src/lib/higher-ed/dataverse/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its view (~200 B each; 20k alumni ~4 MB).
export const GET = withCronRun('dataverse-sync', async () => {
  const connections = await prisma.institutionDataverseConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncDataverse(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('dataverse-sync', 'he_dataverse_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
