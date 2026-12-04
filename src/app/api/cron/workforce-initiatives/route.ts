import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runInitiativeResearch } from '@/lib/workforce/initiatives'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Hourly (vercel.json): researches local workforce initiatives for up to 16 areas a run, 8 at a time (owner, 2026-12-04: faster): each state, the boards that
// issue RFPs, the hardest-hit small and mid-size places and boards the owner named (~230 areas), and files them in the CRM as ranked
// "Workforce opportunities" with who drives each one, its money and a pitch (src/lib/workforce/initiatives.ts). Haiku 5.5 with at
// most 5 searches: ~$0.05-0.10 an area, capped at INITIATIVES_DAILY_USD (default $10) a day; each area again after 90 days.
// Data: a few narrow rows an area, under 5 MB a day.
export const GET = withCronRun('workforce-initiatives', async () => {
  const result = await runInitiativeResearch({ maxAreas: 16, deadlineMs: 240_000, concurrency: 8 })
  if (result.areas) {
    captureServerEvent('system', 'workforce_initiatives_researched', {
      areas: result.areas, found: result.found, opportunitiesCreated: result.opportunitiesCreated, peopleCreated: result.peopleCreated, signals: result.signals, combined: result.combined,
      costUsd: result.costUsd, remaining: result.remaining,
    })
  }
  return NextResponse.json(result)
}, { recordResult: true })
