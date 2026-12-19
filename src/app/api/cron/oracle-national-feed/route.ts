import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runOracleNationalFeed } from '@/lib/jobs/oracle-national-feed'

export const maxDuration = 300

// Hourly: one sixth of ~300 employers' Oracle Recruiting sites (US jobs), confirming the jobs we hold, archiving ours that left and
// adding new ones that pass the import screen. See src/lib/jobs/oracle-national-feed.ts.
export const GET = withCronRun('oracle-national-feed', async () => NextResponse.json(await runOracleNationalFeed()), { recordResult: true })
