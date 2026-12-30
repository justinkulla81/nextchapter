import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AVERAGE_WEEKS_UNEMPLOYED, CHECKED_FOR_EDITION, LTU_JAN_SEP } from '@/lib/facts/current-figures'
import { latestReport } from '@/lib/reports'

const plain = fs
  .readFileSync(path.join(process.cwd(), `src/app/reports/${CHECKED_FOR_EDITION}/report-body.ts`), 'utf8')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')

describe('current figures', () => {
  it('were checked against the newest report', () => {
    expect(CHECKED_FOR_EDITION, 'A new report is out: update src/lib/facts/current-figures.ts from it, then set CHECKED_FOR_EDITION').toBe(latestReport()?.slug)
  })
  it('match what the report says', () => {
    const wc = LTU_JAN_SEP.whiteCollarShare
    const all = LTU_JAN_SEP.allShare
    const senior = LTU_JAN_SEP.whiteCollar55to64
    expect(plain).toContain(`${wc.change} points for white-collar workers (${wc.y2025}% to ${wc.y2026}%, ±${wc.margin90})`)
    expect(plain).toContain(`${all.change} points for all workers (${all.y2025}% to ${all.y2026}%, margin ±${all.margin90})`)
    expect(plain).toContain(`(${senior.y2025.toFixed(1)}% to ${senior.y2026}% of the unemployed out 27 weeks or more)`)
    expect(plain).toContain(`average duration ${AVERAGE_WEEKS_UNEMPLOYED.yearEarlier} to ${AVERAGE_WEEKS_UNEMPLOYED.weeks} weeks`)
  })
})
