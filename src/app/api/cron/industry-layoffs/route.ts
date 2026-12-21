import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { runIndustryLayoffs } from '@/lib/workforce/industries-data'

// Daily (in bundle-market-data): industry tracking (src/lib/workforce/industries-data.ts). Stores the sector of new WARN notices,
// rebuilds layoffs by industry nationwide ('industry-layoffs'), each tracking region's open jobs by occupation and, monthly, its
// industries from the QCEW open data files, and hands new layoffs in a tracked industry to the notification hook. About 0.6 MB of
// database reads a run for one tracking region (the figures are listed at the top of industries-data.ts).
export const maxDuration = 300

export const GET = withCronRun('industry-layoffs', async () => {
  const result = await runIndustryLayoffs()
  return NextResponse.json({ ok: true, ...result })
}, { recordResult: true })
