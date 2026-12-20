import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncGoogleGroup } from '@/lib/higher-ed/google-groups/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Google Workspace group sync (src/lib/higher-ed/google-groups/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its group (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('google-groups-sync', async () => {
  const connections = await prisma.institutionGoogleGroupConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncGoogleGroup(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('google-groups-sync', 'he_google_groups_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
