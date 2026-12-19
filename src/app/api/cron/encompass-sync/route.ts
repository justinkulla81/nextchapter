import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncEncompass } from '@/lib/higher-ed/encompass/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Anthology Encompass sync (src/lib/higher-ed/encompass/sync.ts). Reading is shared across colleges: 120 s in
// all, at least 20 s each; each college carries on from its watermark. The bundle starts at 09:00 UTC (03:00 Central in
// winter) and this runs early in it: outside Encompass's business hours and before its 03:30-07:00 Central maintenance. Database reads: per window, the held roster fields of the members in it (~200 B each).
export const GET = withCronRun('encompass-sync', async () => {
  const connections = await prisma.institutionEncompassConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const end = Date.now() + 120_000
  const results: Record<string, unknown> = {}
  for (const [i, c] of connections.entries()) {
    const share = Math.max(20_000, (end - Date.now()) / (connections.length - i))
    const r = await syncEncompass(c.institutionId, { deadline: Date.now() + share })
    results[c.institutionId] = r
    captureServerEvent('encompass-sync', 'he_encompass_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, caughtUp: r.caughtUp, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
