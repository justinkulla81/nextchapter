import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { discoverCompetitorBoards } from '@/lib/vision/competitor-board-discovery'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 800

// Weekly (in bundle-sunday), up to 9 minutes: the search for new competitor job boards on the websites of the economic
// development groups, workforce boards and chambers in our directories, each site rechecked after 30 days (so the whole list is
// searched about once a month). See src/lib/vision/competitor-board-discovery.ts.
export const GET = withCronRun('competitor-board-discovery', async () => {
  const r = await discoverCompetitorBoards(540_000)
  captureServerEvent('cron', 'competitor_board_discovery_run', { sites: r.sites, due: r.due, checked: r.checked, found: r.found, added: r.added })
  console.log(`competitor-board-discovery: ${JSON.stringify(r)}`)
  return NextResponse.json(r)
})
