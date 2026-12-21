import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withCronRun } from '@/lib/cron/run'
import { syncMailchimp } from '@/lib/higher-ed/mailchimp/sync'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Nightly Mailchimp audience sync (src/lib/higher-ed/mailchimp/sync.ts) for every connected college.
// Database reads: per college, the held roster fields of the people in its audience (~200 B each; 20k people ~4 MB).
export const GET = withCronRun('mailchimp-sync', async () => {
  const connections = await prisma.institutionMailchimpConnection.findMany({ where: { status: 'CONNECTED' }, select: { institutionId: true } })
  const results: Record<string, unknown> = {}
  for (const c of connections) {
    const r = await syncMailchimp(c.institutionId)
    results[c.institutionId] = r
    captureServerEvent('mailchimp-sync', 'he_mailchimp_synced', { institutionId: c.institutionId, trigger: 'nightly', read: r.read, imported: r.imported, updated: r.updated, error: r.error ?? null })
  }
  return NextResponse.json({ colleges: connections.length, results })
}, { recordResult: true })
