import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// A cron that loads the whole job board runs out of memory on the default 2 GB. In a bundle the bundle's own function is what runs, so the
// bundle needs the memory, not only the job inside it: bundle-daily-1200 was missed and was killed on 2027-01-01, with five jobs unrun.
const { functions } = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { functions: Record<string, { memory?: number }> }

describe('memory for crons that load the job board', () => {
  it.each(['job-search-daily', 'bundle-daily-1200', 'market-size', 'bundle-market-data', 'pivot-market'])('%s has 4 GB', (job) => {
    expect(functions[`src/app/api/cron/${job}/route.ts`]?.memory).toBe(4096)
  })
})
