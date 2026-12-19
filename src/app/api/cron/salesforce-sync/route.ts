import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncSalesforce } from '@/lib/higher-ed/salesforce/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Salesforce Education Cloud sync (src/lib/higher-ed/salesforce/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its list view (~200 B each; 20k alumni ~4 MB).
export const GET = withCronRun('salesforce-sync', async () => {
  const connections = await prisma.institutionSalesforceConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncSalesforce(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('salesforce-sync', 'he_salesforce_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
