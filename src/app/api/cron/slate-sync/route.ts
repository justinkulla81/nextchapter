import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncSlate } from '@/lib/higher-ed/slate/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Slate sync (src/lib/higher-ed/slate/sync.ts) for every connected college, one at a time.
// Database reads: the connection rows (one per college) plus, per college, the held roster fields of the people its
// query returned (~200 B a person), the members matched to its gifts and its updates export (~300 B an alum).
// 20k alumni is ~10 MB a night; well under 0.1 GB a day for dozens of colleges.
export const GET = withCronRun('slate-sync', async () => {
  const connections = await prisma.institutionSlateConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncSlate(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('slate-sync', 'he_slate_synced', {
      institutionId: c.institutionId,
      trigger: 'nightly',
      rosterRead: r.roster?.read ?? 0,
      rosterImported: r.roster?.imported ?? 0,
      rosterUpdated: r.roster?.updated ?? 0,
      giftsImported: r.gifts?.imported ?? 0,
      rowsSent: r.push?.sent ?? 0,
      error: r.error ?? null,
    })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
