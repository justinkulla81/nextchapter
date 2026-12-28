import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runMoverCheckIns } from '@/lib/workforce/move-verification-data'

// Daily (in bundle-afternoon): mover check-ins for talent-attraction organizations, 30, 90 and 180 days after sign-up, for people
// who lived outside the region and planned to move (src/lib/workforce/move-verification.ts). Safe to repeat: a check-in is sent
// once (status SENT). Reads only people who signed up in the last 201 days with no check-in yet and check-ins already due, by
// index: ~60 KB a day for One Louisville.
export const maxDuration = 300

export const GET = withCronRun('mover-checkins', async () => {
  const result = await runMoverCheckIns()
  return NextResponse.json({ ok: true, ...result })
}, { recordResult: true })
