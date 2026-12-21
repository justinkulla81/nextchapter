import { NextResponse } from 'next/server'
import { runUsajobsBoardFeed } from '@/lib/jobs/usajobs-board-feed'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 300

// Daily (2026-12-21; was weekly in bundle-gov-jobs). Federal jobs from the USAJOBS Search API onto the job board.
export const GET = withCronRun('usajobs-board-feed', async () => {
  const result = await runUsajobsBoardFeed()
  console.log(`usajobs-board-feed: ${JSON.stringify(result)}`)
  return NextResponse.json(result)
}, { recordResult: true })
