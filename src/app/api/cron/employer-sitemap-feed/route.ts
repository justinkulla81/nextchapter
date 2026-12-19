import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runEmployerSitemapFeed } from '@/lib/jobs/employer-sitemap-feed'

export const maxDuration = 300

// Every 2 hours: reads a quarter of the large employers' career-site sitemaps (Boeing, Northrop Grumman, L3Harris, McKesson, Amgen,
// Comcast, Palo Alto Networks ...), confirms jobs still listed, archives ours that left and adds new US jobs that pass the import screen.
// See src/lib/jobs/employer-sitemap-feed.ts.
export const GET = withCronRun('employer-sitemap-feed', async () => NextResponse.json(await runEmployerSitemapFeed()), { recordResult: true })
