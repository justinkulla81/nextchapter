import { describe, expect, it } from 'vitest'
import { buildWeeklyEmail, changeScore, pickDecision, previousWeek, readWeeklyEmailKey, weekOf, weeklyChanges, weeklyEmailKey, weeklyEmailOn, withWeek, type MetroWeek } from './weekly-email'
import { DEFAULT_TRACKED_MARKETS, metroStates, readTrackedMarkets, shortMetroName } from './org-markets-rules'

const metro = (over: Partial<MetroWeek>): MetroWeek => ({
  cbsa: '31140', name: 'Louisville', role: 'region', degreeOpen: null, degreeOpenPrev: null,
  layoffWorkers7: 0, layoffWorkersPrev7: 0, layoffNotices7: 0, topLayoff: null, matchedOpenJobs: null, claims: null, ...over,
})

describe('weekly changes', () => {
  it('ranks a doubled market layoff above a small move in openings, and keeps three', () => {
    const metros = [
      metro({ degreeOpen: 2140, degreeOpenPrev: 2100 }),
      metro({ cbsa: '19100', name: 'Dallas', role: 'market', layoffWorkers7: 420, layoffWorkersPrev7: 180, matchedOpenJobs: 41, topLayoff: { employer: 'Acme Bank', workers: 300, sector: 'Finance & insurance' } }),
      metro({ cbsa: '34980', name: 'Nashville', role: 'market', claims: { state: 'TN', last4: 12000, change: 0.25 } }),
    ]
    const changes = weeklyChanges(metros, { signups7: 3, signupsPrev7: 3 })
    expect(changes[0]).toMatchObject({ kind: 'layoffs', cbsa: '19100', delta: 'doubled from 180 last week' })
    expect(changes[0].why).toContain('41 of your open jobs fit')
    expect(changes.map((c) => c.kind)).toEqual(['layoffs', 'claims', 'degree_jobs'])
    const email = buildWeeklyEmail('One Louisville', metros, null)
    expect(email.changes).toHaveLength(3)
    expect(email.quiet).toBe(false)
    expect(email.headline).toBe('420 workers in new layoff notices in Dallas, doubled from 180 last week')
  })

  it('reports a state claims figure once and ignores small claim moves', () => {
    const c = { state: 'KY', last4: 7500, change: 0.12 }
    expect(weeklyChanges([metro({ claims: c }), metro({ cbsa: 'x', claims: c })], null).filter((x) => x.kind === 'claims')).toHaveLength(1)
    expect(weeklyChanges([metro({ claims: { ...c, change: 0.05 } })], null)).toHaveLength(0)
  })

  it('is quiet when nothing moved', () => {
    const e = buildWeeklyEmail('One Louisville', [metro({ degreeOpen: 10, degreeOpenPrev: 10 })], { signups7: 0, signupsPrev7: 0 })
    expect(e.quiet).toBe(true)
    expect(e.decision.kind).toBe('open_portal')
  })

  it('damps small bases', () => {
    expect(changeScore(4, 2)).toBeLessThan(changeScore(700, 400))
    expect(changeScore(5, 5)).toBe(0)
  })
})

describe('the one decision', () => {
  it('suggests recruiting from a market whose layoffs rose and fit open jobs', () => {
    const d = pickDecision([metro({ cbsa: '19100', name: 'Dallas', role: 'market', layoffWorkers7: 420, layoffWorkersPrev7: 180, matchedOpenJobs: 41, topLayoff: { employer: 'A', workers: 300, sector: 'Finance & insurance' } })], null)
    expect(d).toMatchObject({ kind: 'recruit_market', button: 'Share 41 jobs with Dallas', path: '/hub/regionjobs?market=19100' })
    expect(d.text).toContain('Dallas finance & insurance layoffs doubled')
  })

  it('falls back to a local layoff, then falling sign-ups', () => {
    expect(pickDecision([metro({ layoffWorkers7: 120, topLayoff: { employer: 'Ford', workers: 120, sector: null } })], null).kind).toBe('region_layoff')
    expect(pickDecision([metro({})], { signups7: 1, signupsPrev7: 6 }).kind).toBe('grow_signups')
  })

  it('does not suggest a market with no matched jobs', () => {
    expect(pickDecision([metro({ cbsa: '19100', name: 'Dallas', role: 'market', layoffWorkers7: 420, layoffWorkersPrev7: 0 })], null).kind).toBe('open_portal')
  })
})

describe('history and keys', () => {
  it('keys weeks by Monday and finds the previous week', () => {
    expect(weekOf(new Date('2026-12-21T10:00:00Z'))).toBe('2026-12-21')
    expect(weekOf(new Date('2026-12-27T10:00:00Z'))).toBe('2026-12-21')
    const h = withWeek(withWeek(null, { weekOf: '2026-12-14', degree: { a: 1 } }), { weekOf: '2026-12-21', degree: { a: 2 } })
    expect(previousWeek(h, '2026-12-21')?.degree.a).toBe(1)
    expect(withWeek(h, { weekOf: '2026-12-21', degree: { a: 3 } }).weeks).toHaveLength(2)
  })

  it('round-trips the click key and reads the setting', () => {
    expect(readWeeklyEmailKey(weeklyEmailKey('org1', 'recruit_market'))).toEqual({ orgId: 'org1', decision: 'recruit_market' })
    expect(readWeeklyEmailKey('weekly-read')).toBeNull()
    expect(weeklyEmailOn({ weeklyEmail: true })).toBe(true)
    expect(weeklyEmailOn({})).toBe(false)
  })
})

describe('tracked markets', () => {
  it('reads codes or objects, and null when unset', () => {
    expect(readTrackedMarkets({ trackedMarkets: ['19100', { cbsa: '34980' }, 'bad', '19100'] })).toEqual(['19100', '34980'])
    expect(readTrackedMarkets({})).toBeNull()
    expect(DEFAULT_TRACKED_MARKETS).toEqual(['19100', '34980', '16980'])
  })

  it('splits states and names', () => {
    expect(metroStates({ states: 'KY-IN', st: 'KY' })).toEqual(['KY', 'IN'])
    expect(shortMetroName('Louisville/Jefferson County')).toBe('Louisville')
    expect(shortMetroName('Dallas-Fort Worth-Arlington')).toBe('Dallas')
  })
})
