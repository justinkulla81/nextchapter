import { NextResponse } from 'next/server'
import { runRegionalEmployerFeed } from '@/lib/jobs/regional-employer-feed'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 300

// Weekly (in bundle-gov-jobs-2). The Louisville region's large employers' own job systems onto the job board, local jobs only
// (see regional-employer-boards.ts).
export const GET = withCronRun('regional-employer-feed', async () => {
  const result = await runRegionalEmployerFeed()
  console.log(`regional-employer-feed: ${JSON.stringify(result)}`)
  return NextResponse.json(result)
}, { recordResult: true })
