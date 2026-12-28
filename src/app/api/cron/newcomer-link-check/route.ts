import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runNewcomerLinkChecks } from '@/lib/newcomers/link-check-server'

// Monthly per item: runs weekly in bundle-sunday and asks only the published newcomer welcome links not checked in the last 25 days,
// once each, after the site's robots.txt, and flags a broken one on the organization's to-do list (src/lib/newcomers/link-check.ts).
// Never unpublishes anything. Safe to repeat: a second run finds nothing due. Reads at most 2,000 narrow rows (~0.3 MB) a run.
export const maxDuration = 300

export const GET = withCronRun('newcomer-link-check', async () => {
  const result = await runNewcomerLinkChecks()
  return NextResponse.json({ ok: true, ...result })
}, { recordResult: true })
