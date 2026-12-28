import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncMoodle } from '@/lib/higher-ed/moodle/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Moodle sync (src/lib/higher-ed/moodle/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its cohort (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('moodle-sync', async () => {
  const connections = await prisma.institutionMoodleConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncMoodle(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('moodle-sync', 'he_moodle_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
