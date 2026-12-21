import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncConstantContact } from '@/lib/higher-ed/constant-contact/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Constant Contact list sync (src/lib/higher-ed/constant-contact/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people on its list (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('constant-contact-sync', async () => {
  const connections = await prisma.institutionConstantContactConnection.findMany({ where: { status: 'CONNECTED', listId: { not: null } }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncConstantContact(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('constant-contact-sync', 'he_constant_contact_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
