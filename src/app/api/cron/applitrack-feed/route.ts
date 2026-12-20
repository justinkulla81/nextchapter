import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runAppliTrackFeed } from '@/lib/jobs/applitrack-feed'

export const maxDuration = 300

// Every 4 hours, one sixth of the AppliTrack school districts (so each district once a day): confirming the jobs we hold, archiving
// ours that left and adding new ones that pass the import screen. See src/lib/jobs/applitrack-feed.ts.
export const GET = withCronRun('applitrack-feed', async () => NextResponse.json(await runAppliTrackFeed()), { recordResult: true })
