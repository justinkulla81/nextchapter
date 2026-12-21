import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { isBotChallenge } from '@/lib/jobs/board-discovery-rules'
import { RERUN_SAFE_JOBS } from '@/lib/cron/schedule'

describe('Workday site check', () => {
  it('tells a bot challenge from a rate limit', () => {
    expect(isBotChallenge(429, 'challenge')).toBe(true)
    expect(isBotChallenge(403, 'Challenge')).toBe(true)
    expect(isBotChallenge(429, null)).toBe(false)
    expect(isBotChallenge(200, 'challenge')).toBe(false)
  })

  it('runs hourly and can be rerun', () => {
    const crons = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).crons as { path: string; schedule: string }[]
    expect(crons.find((c) => c.path === '/api/cron/workday-site-check')?.schedule).toMatch(/^\d+ \* \* \* \*$/)
    expect(RERUN_SAFE_JOBS.has('workday-site-check')).toBe(true)
  })
})
