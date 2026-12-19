import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncEllucian } from '@/lib/higher-ed/ellucian/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Ellucian Ethos sync (src/lib/higher-ed/ellucian/sync.ts). Reading is shared across colleges: 150 s in all,
// split evenly (at least 20 s each), and each college carries on from its cursor the next night. Imports run after a
// college's reads (at most 8,000 changed rows), so the job stays well inside the bundle's time.
// Database reads: per 500 people read, their held roster fields (~100 KB); ~20 MB for a 100k-person pass.
export const GET = withCronRun('ellucian-sync', async () => {
  const connections = await prisma.institutionEllucianConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const end = Date.now() + 150_000
  const results: Record<string, unknown> = {}
  for (const [i, c] of connections.entries()) {
    const share = Math.max(20_000, (end - Date.now()) / (connections.length - i))
    const r = await syncEllucian(c.institutionId, { deadline: Date.now() + share })
    results[c.institutionId] = r
    captureServerEvent('ellucian-sync', 'he_ellucian_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, degrees: r.degrees, gifts: r.gifts, giftsUnavailable: !!r.giftsUnavailable, passDone: r.passDone, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
