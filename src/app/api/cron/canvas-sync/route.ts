import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncCanvas } from '@/lib/higher-ed/canvas/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Canvas sync (src/lib/higher-ed/canvas/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the students read (~200 B each; 20k students ~4 MB).
export const GET = withCronRun('canvas-sync', async () => {
  const connections = await prisma.institutionCanvasConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncCanvas(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('canvas-sync', 'he_canvas_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
