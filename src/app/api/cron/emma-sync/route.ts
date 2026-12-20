import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncEmma } from '@/lib/higher-ed/emma/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Emma group sync (src/lib/higher-ed/emma/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its group (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('emma-sync', async () => {
  const connections = await prisma.institutionEmmaConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncEmma(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('emma-sync', 'he_emma_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
