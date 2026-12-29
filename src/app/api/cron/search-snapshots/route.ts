import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { refreshSearchFactsSnapshot } from '@/lib/jobs/board-search-index'
import { refreshJobSocsSnapshot } from '@/lib/jobs/search-breadth-server'

export const maxDuration = 800

// A snapshot younger than this is left alone, so a second run (a retry, "Run now") reads nothing.
const SKIP_IF_YOUNGER_MS = 5 * 60 * 60_000

// Every six hours: brings the board search's facts and the job occupations up to now and stores them for every instance, so a member's page
// only downloads them. Rebuilding them on the page, beside the ~640k-job board, killed the instance for memory (2026-12-28).
// Data: the jobs changed since the last run (~15k narrow rows each) plus the last snapshots from storage (~34 MB), about 0.2 GB a day;
// once a week the whole table (~700k narrow rows, ~0.2 GB each). One after the other, so only one is in memory while it is built.
export const GET = withCronRun(
  'search-snapshots',
  async () => {
    const started = Date.now()
    const facts = await refreshSearchFactsSnapshot(SKIP_IF_YOUNGER_MS)
    const occupations = await refreshJobSocsSnapshot(SKIP_IF_YOUNGER_MS)
    return NextResponse.json({ facts, occupations, ms: Date.now() - started })
  },
  { recordResult: true }
)
