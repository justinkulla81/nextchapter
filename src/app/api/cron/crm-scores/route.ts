import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { recomputeCrmScores } from '@/lib/crm/recompute-scores'
import { rescoreStoredInitiatives } from '@/lib/workforce/initiatives'

export const maxDuration = 300

// Nightly (vercel.json): recomputes every CRM priority score with its reasons (src/lib/crm/recompute-scores.ts). Reads ~5k open
// opportunities and ~22k people, narrow rows, about 30 MB a run; then re-ranks the ~1k stored workforce initiatives (~3 MB) and
// writes each lead's pitch.
export const GET = withCronRun('crm-scores', async () => {
  const { top: _top, ...result } = await recomputeCrmScores()
  const initiatives = await rescoreStoredInitiatives()
  return NextResponse.json({ ...result, initiatives: initiatives.rescored })
}, { recordResult: true })
