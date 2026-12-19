import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runSchoolSpringFeed } from '@/lib/jobs/schoolspring-feed'

export const maxDuration = 300

// Every 6 hours: lists the school-district jobs SchoolSpring shows from the last 120 days, confirms the ones we hold, archives ours
// that left, and adds new ones that pass the import screen, with their full text. See src/lib/jobs/schoolspring-feed.ts.
export const GET = withCronRun('schoolspring-feed', async () => NextResponse.json(await runSchoolSpringFeed()), { recordResult: true })
