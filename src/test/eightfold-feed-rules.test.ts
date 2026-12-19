import { describe, expect, it } from 'vitest'
import { EIGHTFOLD_WINDOW_PAGES, eightfoldJobUrl, isRateLimited, listLocation, pagesForRun, usPlace } from '@/lib/jobs/eightfold-feed-rules'
import { EIGHTFOLD_BOARDS } from '@/lib/jobs/eightfold-boards'

describe('eightfold feed rules', () => {
  it('reads US places from standardized locations', () => {
    expect(usPlace({ standardizedLocations: ['US', 'Nashville, TN, US'] })).toEqual({ city: 'Nashville', state: 'TN' })
    expect(usPlace({ standardizedLocations: ['CO,US'] })).toEqual({ city: null, state: 'CO' })
    expect(usPlace({ standardizedLocations: ['Bangalore, KA, IN'] })).toBeNull()
    expect(listLocation({ standardizedLocations: ['US'] })).toBe('United States')
  })
  it('reads a small board whole and a big one by hourly window', () => {
    expect(pagesForRun(110, new Date())).toEqual({ pages: Array.from({ length: 11 }, (_, i) => i), whole: true })
    const big = pagesForRun(6369, new Date(Date.UTC(2026, 11, 19, 5)))
    expect(big.whole).toBe(false)
    expect(big.pages[0]).toBe(0)
    expect(big.pages.length).toBe(EIGHTFOLD_WINDOW_PAGES + 1)
    // Over the windows' hours (53 for 637 pages) every page is read.
    const seen = new Set<number>()
    for (let h = 0; h < 53; h++) pagesForRun(6369, new Date(Date.UTC(2026, 11, 19, h))).pages.forEach((p) => seen.add(p))
    expect(seen.size).toBe(637)
  })
  it('spots rate-limit answers and builds job links', () => {
    expect(isRateLimited(429, '')).toBe(true)
    expect(isRateLimited(200, 'Please try again later')).toBe(true)
    expect(isRateLimited(200, '{"status": 200}')).toBe(false)
    expect(eightfoldJobUrl('ngc.eightfold.ai', 1340075350554)).toBe('https://ngc.eightfold.ai/careers/job/1340075350554')
  })
  it('lists each host once', () => {
    expect(new Set(EIGHTFOLD_BOARDS.map((b) => b.host)).size).toBe(EIGHTFOLD_BOARDS.length)
  })
})
