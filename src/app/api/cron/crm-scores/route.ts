import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { recomputeCrmScores } from '@/lib/crm/recompute-scores'

export const maxDuration = 300

// Nightly (vercel.json): recomputes every CRM priority score with its reasons (src/lib/crm/recompute-scores.ts). Reads ~5k open
// opportunities and ~22k people, narrow rows, about 30 MB a run.
export const GET = withCronRun('crm-scores', async () => {
  const { top: _top, ...result } = await recomputeCrmScores()
  return NextResponse.json(result)
}, { recordResult: true })
