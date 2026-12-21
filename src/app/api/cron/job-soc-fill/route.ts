import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { getTitleIndex } from '@/lib/careers/taxonomy'
import { fillMissingSoc } from '@/lib/jobs/soc-fill'
import { captureServerEvent } from '@/lib/posthog/server'

// Daily, last in bundle-data-light: places open jobs that came in with no occupation code (src/lib/jobs/soc-fill.ts).
// Reads id and title only from a partial index of the unplaced rows, up to 60k a run (~80 B a row, ~5 MB), and stamps the
// rows it cannot place so they are not read again. Safe to rerun: a placed or stamped row leaves the work list.
export const maxDuration = 300

export const GET = withCronRun('job-soc-fill', async () => {
  const index = await getTitleIndex()
  if (!index) throw new Error('job-soc-fill: occupation title index unavailable')
  const stats = await fillMissingSoc(index, { deadline: Date.now() + 240_000 })
  captureServerEvent('cron', 'job_soc_fill_run', { ...stats })
  return NextResponse.json({ ok: true, ...stats })
})
