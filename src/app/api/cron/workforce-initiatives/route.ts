import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runInitiativeResearch } from '@/lib/workforce/initiatives'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Hourly (vercel.json): researches local workforce initiatives for up to 8 areas a run, 4 at a time: every workforce board's area
// (560, the ones that issue RFPs first) and every state, and files them in the CRM as ranked "Workforce opportunities" with who
// drives each one, its money and a pitch (src/lib/workforce/initiatives.ts). About $1 an area; capped at INITIATIVES_DAILY_USD
// (default $100) a day, so the first pass of ~611 areas takes about 6 days; each area again after 90 days. Data: a few narrow rows
// an area (under 5 MB a day).
export const GET = withCronRun('workforce-initiatives', async () => {
  const result = await runInitiativeResearch({ maxAreas: 8, deadlineMs: 150_000, concurrency: 4 })
  if (result.areas) {
    captureServerEvent('system', 'workforce_initiatives_researched', {
      areas: result.areas, found: result.found, opportunitiesCreated: result.opportunitiesCreated, peopleCreated: result.peopleCreated, signals: result.signals, combined: result.combined,
      costUsd: result.costUsd, remaining: result.remaining,
    })
  }
  return NextResponse.json(result)
}, { recordResult: true })
