import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { refreshAllCompetitorBoards } from '@/lib/vision/competitor-boards'
import { runCompetitorBoardEmployerFeed } from '@/lib/jobs/competitor-board-employer-feed'
import { captureServerEvent } from '@/lib/posthog/server'

export const maxDuration = 800

// Weekly (in bundle-wednesday). 1: read each competitor job board (Getro/Findem, Cavuno, JBoard) for its job and employer counts and
// find each employer's own job system (up to 5 minutes). 2: read those employers' jobs from their own systems, kept to the
// board's states (up to ~6 minutes). See src/lib/vision/competitor-boards.ts and src/lib/jobs/competitor-board-employer-feed.ts.
export const GET = withCronRun('competitor-boards', async (_request, ctx) => {
  const stage = (s: string) => ctx.progress({ stage: s, at: new Date().toISOString() })
  const boards = await refreshAllCompetitorBoards(300_000)
  await stage('boards read')
  const feed = await runCompetitorBoardEmployerFeed(stage)
  const created = Object.values(feed).reduce((n, r) => n + r.created, 0)
  captureServerEvent('cron', 'competitor_boards_run', { boards: boards.boards, read: boards.read, failed: boards.failed, identified: boards.identified, filedToCrm: boards.filedToCrm, jobsCreated: created })
  const summary = { boards: { ...boards, results: boards.results.map((r) => ({ url: r.url, ok: r.ok, jobCount: r.jobCount, employers: r.employers, identified: r.identified, error: r.error })) }, feed }
  console.log(`competitor-boards: ${JSON.stringify(summary)}`)
  return NextResponse.json(summary)
})
