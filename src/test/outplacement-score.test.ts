import { describe, it, expect } from 'vitest'
import { scoreOutplacementLead, layoffSizeFit, layoffTiming, inferredBand, type OutplacementScoreInput } from '@/lib/crm/outplacement-score'

const now = new Date('2026-12-04T12:00:00Z')
const day = (n: number) => new Date(now.getTime() + n * 86_400_000)
const base: OutplacementScoreInput = {
  quality: 'A', sizeBand: 'MID', opened12mo: null, hiringStates: null, layoffEmployees: 200, noticeStates: 1,
  layoffDate: day(30), workCollar: null, sameBuyerLeads: 0, notices12mo: 1, nextStepDueAt: null, committedFollowUpAt: null,
  outplacementProvider: null, outplacementNote: null, newsHeadlines: [], board: null, warmPath: 0, contactCount: 3, now,
}

describe('outplacement lead score', () => {
  it('ranks a mid-size employer above a giant and a tiny one, all else equal', () => {
    const mid = scoreOutplacementLead(base).score
    const giant = scoreOutplacementLead({ ...base, sizeBand: 'MEGA', layoffEmployees: 8000 }).score
    const tiny = scoreOutplacementLead({ ...base, sizeBand: 'SMALL', layoffEmployees: 12 }).score
    expect(mid).toBeGreaterThan(giant + 15)
    expect(mid).toBeGreaterThan(tiny + 10)
  })

  it('treats a passed layoff date as a closing window, not an overdue deadline', () => {
    const ahead = scoreOutplacementLead(base).score
    const longAgo = scoreOutplacementLead({ ...base, layoffDate: day(-400) })
    expect(ahead).toBeGreaterThan(longAgo.score + 10)
    expect(longAgo.why).not.toMatch(/overdue/)
    expect(layoffTiming(day(-10), now)).toBeGreaterThan(layoffTiming(day(-60), now))
  })

  it('still counts a promise made to a person as urgent', () => {
    const s = scoreOutplacementLead({ ...base, layoffDate: day(-400), committedFollowUpAt: day(-2) })
    expect(s.parts.need).toBe(15)
    expect(s.why).toMatch(/follow-up overdue/)
  })

  it('cuts the score when a big outplacement firm is already named', () => {
    const s = scoreOutplacementLead({ ...base, outplacementProvider: 'LHH' })
    expect(s.providerFactor).toBeLessThan(0.5)
    expect(s.why).toMatch(/already has a provider/)
  })

  it('adds for funding, leadership support, market data, backlash, a repeat buyer, stakeholders and white-collar roles', () => {
    const plain = scoreOutplacementLead(base)
    const board = { name: 'Acme County WDB', fitScore: 100, initiativeScore: 75, servesDisplaced: true, openBids: 1,
      localLeaderBacked: true, governorBacked: false, otherLayoffs90d: 1200, aiConcern: 2 }
    const hot = scoreOutplacementLead({
      ...base, board, workCollar: 'white', sameBuyerLeads: 2, contactCount: 6,
      newsHeadlines: [{ headline: 'Acme slammed for layoffs despite record profits', publisher: 'Paper A' }],
    })
    expect(hot.score).toBeGreaterThan(plain.score + 30)
    expect(hot.parts.funding).toBe(10)
    expect(hot.parts.support).toBe(5)
    expect(hot.parts.market).toBe(10)
    expect(hot.parts.repeatBuyer).toBe(5)
    expect(hot.parts.stakeholders).toBe(10)
    expect(hot.parts.software).toBe(5)
    expect(hot.why).toMatch(/funded workforce board: Acme County WDB/)
    const governor = scoreOutplacementLead({ ...base, board: { ...board, localLeaderBacked: false, governorBacked: true } })
    expect(governor.parts.support).toBe(3)
  })

  it('never scores above 100', () => {
    const max = scoreOutplacementLead({
      ...base, quality: 'A', warmPath: 1, contactCount: 9, workCollar: 'white', sameBuyerLeads: 3,
      newsHeadlines: Array.from({ length: 5 }, (_, k) => ({ headline: 'backlash over layoffs', publisher: `P${k}` })),
      board: { name: 'B', fitScore: 130, initiativeScore: 90, servesDisplaced: true, openBids: 2, localLeaderBacked: true, governorBacked: true, otherLayoffs90d: 5000, aiConcern: 3 },
    })
    expect(max.score).toBeLessThanOrEqual(100)
    expect(max.score).toBeGreaterThan(95)
  })

  it('guesses size from the hiring profile when no band is stored', () => {
    expect(inferredBand(5000, 40, 1)).toBe('MEGA')
    expect(inferredBand(50, 3, 1)).toBeNull()
    expect(inferredBand(null, null, 1)).toBeNull()
    expect(layoffSizeFit(200)).toBe(1)
    expect(layoffSizeFit(8)).toBeLessThan(0.1)
  })
})
