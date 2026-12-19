import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncAnthologyStudent } from '@/lib/higher-ed/anthology-student/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Anthology Student sync (src/lib/higher-ed/anthology-student/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the students it reads (~200 B each; 20k alumni ~4 MB).
export const GET = withCronRun('anthology-student-sync', async () => {
  const connections = await prisma.institutionAnthologyStudentConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncAnthologyStudent(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('anthology-student-sync', 'he_anthology_student_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
