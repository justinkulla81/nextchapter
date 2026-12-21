import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncHubSpot } from '@/lib/higher-ed/hubspot/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly HubSpot sync (src/lib/higher-ed/hubspot/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its list (~200 B each; 20k alumni ~4 MB).
export const GET = withCronRun('hubspot-sync', async () => {
  const connections = await prisma.institutionHubSpotConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncHubSpot(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('hubspot-sync', 'he_hubspot_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
