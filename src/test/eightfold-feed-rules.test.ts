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

describe('older Eightfold job API (sites without the newer search)', () => {
  it('spots the "not enabled" answer', async () => {
    const { isSearchNotEnabled } = await import('@/lib/jobs/eightfold-feed-rules')
    expect(isSearchNotEnabled(403, '{"message": "PCSX is not enabled for this user."}')).toBe(true)
    expect(isSearchNotEnabled(403, '{"message": "Not authorized for PCSX"}')).toBe(false)
    expect(isSearchNotEnabled(429, 'Please try again later')).toBe(false)
  })

  it('reads its free-text places as the newer search writes them', async () => {
    const { v2StandardLocation } = await import('@/lib/jobs/eightfold-feed-rules')
    expect(v2StandardLocation('Aurora, US-CO, United States')).toBe('Aurora, CO, US')
    expect(v2StandardLocation('Irvine, California, United States of America')).toBe('Irvine, CA, US')
    expect(v2StandardLocation('San Jose, CA, USA Office (SANJOSE)')).toBe('San Jose, CA, US')
    expect(v2StandardLocation('Remote, United States')).toBe('US')
    expect(v2StandardLocation('Vienna, VA, USA Office (Federal) (VIENNA,VA)')).toBe('Vienna, VA, US')
    expect(v2StandardLocation('Rochester, NY Office (ROCHESTER)')).toBe('Rochester, NY, US')
    expect(v2StandardLocation('Home - United States Premium (HOMEUSP)')).toBe('US')
    expect(v2StandardLocation('Bangalore, Karnataka, India')).toBeNull()
    expect(v2StandardLocation('London, United Kingdom')).toBeNull()
    expect(v2StandardLocation('Toronto, ON, Canada')).toBeNull()
  })

  it('turns a job into the form the feed reads, with its text', async () => {
    const { fromV2, usPlace, listLocation } = await import('@/lib/jobs/eightfold-feed-rules')
    const j = fromV2({ id: 1099558042169, name: 'HVAC Supervisor', locations: ['Aurora, US-CO, United States', 'Leeds, United Kingdom'], t_create: 1798472160, department: ['Construction'], job_description: '<p>Lead the HVAC team.</p>' })
    expect(j.standardizedLocations).toEqual(['Aurora, CO, US'])
    expect(usPlace(j)).toEqual({ city: 'Aurora', state: 'CO' })
    expect(listLocation(j)).toBe('Aurora, CO')
    expect(j.department).toBe('Construction')
    expect(j.description).toBe('<p>Lead the HVAC team.</p>')
  })
})
