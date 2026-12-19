import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncRecruit } from '@/lib/higher-ed/recruit/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Ellucian CRM Recruit sync (src/lib/higher-ed/recruit/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its view (~200 B each; 10k applicants ~2 MB).
export const GET = withCronRun('recruit-sync', async () => {
  const connections = await prisma.institutionRecruitConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncRecruit(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('recruit-sync', 'he_recruit_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
