import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runProjectDomainWatch } from '@/lib/regions/domain-watch-server'

// Weekly (bundle-sunday): emails the owner when the Vercel project has a domain that OUR_HOSTS does not cover and no organization
// holds as its board address (src/lib/regions/domain-watch.ts). One to three Vercel API calls and ~7 narrow database rows a run.
// Safe to repeat: it only reads, and emails the owner at most once a run.
export const maxDuration = 60

export const GET = withCronRun('project-domain-watch', async () => {
  const result = await runProjectDomainWatch()
  return NextResponse.json(result, { status: result.ok ? 200 : 500 })
}, { recordResult: true })
