import { describe, expect, it } from 'vitest'
import { claimsChangeText, claimsSummary, parseAr539 } from './ui-claims'

const HEADER = '"st","rptdate","c1","c2","c3","c4","c5"'
const row = (st: string, week: string, ic: number) => `"${st}","${week}",1,2026-01-01,${ic},0,0`

function weeks(st: string, end: string, n: number, ic: (i: number) => number): string[] {
  const out: string[] = []
  const t = Date.parse(end)
  for (let i = n - 1; i >= 0; i--) out.push(row(st, new Date(t - i * 7 * 86_400_000).toISOString().slice(0, 10), ic(i)))
  return out
}

describe('parseAr539', () => {
  it('reads state, week ending and c3, oldest first, and keeps the last ~60 weeks', () => {
    const csv = [HEADER, ...weeks('KY', '2026-12-12', 80, () => 100), row('TX', '2026-12-12', 900), 'garbage', ''].join('\n')
    const f = parseAr539(csv)
    expect(f.latestWeek).toBe('2026-12-12')
    expect(f.states.TX).toEqual([{ week: '2026-12-12', ic: 900 }])
    expect(f.states.KY.length).toBeGreaterThanOrEqual(59)
    expect(f.states.KY.length).toBeLessThanOrEqual(61)
    expect(f.states.KY[0].week < f.states.KY[1].week).toBe(true)
  })

  it('returns nothing for a file without the expected columns', () => {
    expect(parseAr539('a,b,c\n1,2,3')).toEqual({ latestWeek: null, states: {} })
  })
})

describe('claimsSummary', () => {
  it('sums the newest four weeks against the same weeks 52 weeks earlier', () => {
    // 60 weeks; the newest 4 are 150 each, the rest 100.
    const f = parseAr539([HEADER, ...weeks('KY', '2026-12-12', 60, (i) => (i < 4 ? 150 : 100))].join('\n'))
    const s = claimsSummary('KY', f.states.KY)!
    expect(s.weekEnding).toBe('2026-12-12')
    expect(s.last4).toBe(600)
    expect(s.yearAgo4).toBe(400)
    expect(s.change).toBe(0.5)
  })

  it('has no year-ago figure when those weeks are missing, and nothing under four weeks', () => {
    const f = parseAr539([HEADER, ...weeks('KY', '2026-12-12', 10, () => 50)].join('\n'))
    expect(claimsSummary('KY', f.states.KY)).toMatchObject({ last4: 200, yearAgo4: null, change: null })
    expect(claimsSummary('KY', f.states.KY.slice(0, 3))).toBeNull()
    expect(claimsSummary('KY', undefined)).toBeNull()
  })
})

describe('claimsChangeText', () => {
  it('says the direction in words', () => {
    expect(claimsChangeText(0.184)).toBe('up 18% from a year ago')
    expect(claimsChangeText(-0.04)).toBe('down 4% from a year ago')
    expect(claimsChangeText(0.01)).toBe('about the same as a year ago')
    expect(claimsChangeText(null)).toBe('no year-ago figure')
  })
})
