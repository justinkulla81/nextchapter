import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runEmployerCoverageReport } from '@/lib/jobs/employer-coverage-report'

export const maxDuration = 60

// Mondays (in bundle-monday): emails how many of the large-employer sites' own jobs our board shows, the employers under half, and the
// well-known employers no large-employer feed reads (lib/jobs/employer-coverage-report.ts).
export const GET = withCronRun('employer-coverage-report', async () => NextResponse.json(await runEmployerCoverageReport()))
