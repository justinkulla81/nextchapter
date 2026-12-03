import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runInitiativeResearch } from '@/lib/workforce/initiatives'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 300

// Hourly (vercel.json): researches local workforce initiatives (mayor's, governor's, employer and white-collar retraining, talent
// attraction) for up to 6 RFP-issuing board areas or states a run, 3 at a time, and files them in the CRM as ranked "Workforce
// opportunities" (src/lib/workforce/initiatives.ts). Capped at $15 of Claude spend a day; each area again after 90 days, so once
// the ~176 areas are done (~5 days) a run usually does nothing. Data: a few narrow rows an area (<1 MB a day).
export const GET = withCronRun('workforce-initiatives', async () => {
  const result = await runInitiativeResearch({ maxAreas: 6, deadlineMs: 230_000, concurrency: 3 })
  if (result.areas) {
    captureServerEvent('system', 'workforce_initiatives_researched', {
      areas: result.areas, found: result.found, opportunitiesCreated: result.opportunitiesCreated, peopleCreated: result.peopleCreated,
      costUsd: result.costUsd, remaining: result.remaining,
    })
  }
  return NextResponse.json(result)
}, { recordResult: true })
