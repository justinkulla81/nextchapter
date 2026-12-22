import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { recomputeCrmScores } from '@/lib/crm/recompute-scores'
import { rescoreStoredInitiatives } from '@/lib/workforce/initiatives'
import { unsizedOutplacementEmployers } from '@/lib/crm/outplacement-inputs'
import { classifyCompanySizes } from '@/lib/market/company-size'

export const maxDuration = 300

// Nightly (vercel.json): recomputes every CRM priority score with its reasons (src/lib/crm/recompute-scores.ts). Reads ~5k open
// opportunities and ~22k people, narrow rows, about 30 MB a run; then re-ranks the ~1k stored workforce initiatives (~3 MB) and
// writes each lead's pitch. It also writes the one lead score (src/lib/crm/lead-score/load.ts: ~25k lead orgs and their people,
// deals, chamber, college, directory and bid records, about 25 MB more a run). First it sizes up to 150 outplacement employers nobody has sized yet (one small model call each, cached
// for good in CompanySizeLookup, at most 90 seconds), so the outplacement score's size part rests on an estimate.
export const GET = withCronRun('crm-scores', async () => {
  const sized = await classifyCompanySizes(await unsizedOutplacementEmployers(150), { concurrency: 6, budgetMs: 90_000 }).catch(() => 0)
  const { top: _top, ...result } = await recomputeCrmScores()
  const initiatives = await rescoreStoredInitiatives()
  return NextResponse.json({ ...result, sized, initiatives: initiatives.rescored })
}, { recordResult: true })
