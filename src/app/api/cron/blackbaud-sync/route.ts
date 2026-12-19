import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncInstitution } from '@/lib/higher-ed/blackbaud/sync'
import { blackbaudConfigured } from '@/lib/higher-ed/blackbaud/client'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Raiser's Edge NXT sync (src/lib/higher-ed/blackbaud/sync.ts) for every connected college, one at a time.
// Database reads: the connection rows (one per college) plus, per college, its updates export (~300 B an alum with a CRM
// id; 11k alumni ~3 MB) and the members matched to gifts changed since last night. Well under 0.1 GB a day.
export const GET = withCronRun('blackbaud-sync', async () => {
  if (!blackbaudConfigured()) return NextResponse.json({ skipped: 'BLACKBAUD_* not set' })
  const connections = await prisma.institutionCrmConnection.findMany({ where: { provider: 'BLACKBAUD', status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncInstitution(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('blackbaud-sync', 'he_blackbaud_synced', {
      institutionId: c.institutionId,
      trigger: 'nightly',
      rosterImported: r.roster?.imported ?? 0,
      rosterUpdated: r.roster?.updated ?? 0,
      giftsImported: r.gifts?.imported ?? 0,
      notesWritten: r.push?.notes ?? 0,
      solicitAdded: r.push?.solicitAdded ?? 0,
      solicitRemoved: r.push?.solicitRemoved ?? 0,
      error: r.error ?? null,
    })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
