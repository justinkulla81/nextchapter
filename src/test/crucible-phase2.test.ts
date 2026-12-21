import { describe, expect, it } from 'vitest'
import {
  BASE_CANDIDATE_WHERE,
  candidateWhere,
  cleanCandidateFilters,
  gradYearOptions,
  hardestTier,
  isHiringOutcome,
  isValidGradYear,
  summarizeHiringOutcomes,
} from '@/lib/crucible/employers/candidate-filters'
import {
  contestBriefSchema,
  normalizeWeights,
  parseStoredBrief,
  weightedContestScore,
} from '@/lib/crucible/employers/contest-brief'

describe('candidate filters', () => {
  it('drops unknown values instead of passing them to the database', () => {
    expect(
      cleanCandidateFilters({ track: 'DROP TABLE', state: 'ZZ', gradYear: '20x6', availability: 'ASAP', level: 'EXPERT', function: 'DATA' })
    ).toEqual({ function: 'DATA' })
  })

  it('always keeps the finished + resume + consent gate', () => {
    const w = candidateWhere(cleanCandidateFilters({ state: 'KY', gradYear: '2026', availability: 'NOW', track: 'DATA' }))
    expect(w).toMatchObject(BASE_CANDIDATE_WHERE)
    expect(w.AND).toEqual([{ variant: 'DATA' }, { locationState: 'KY' }, { gradYear: 2026 }, { availability: 'NOW' }])
    expect(candidateWhere({})).toEqual(BASE_CANDIDATE_WHERE)
  })

  it('never filters on score or level reached, and lists everyone who finished and chose to share', () => {
    expect(BASE_CANDIDATE_WHERE).toEqual({ score: { not: null }, resumeFilePath: { not: null }, resumeShareConsent: true })
    expect(cleanCandidateFilters({ level: 'HARD' })).toEqual({})
  })

  it('maps the generalist function to the candidate-side "not sure yet"', () => {
    expect(candidateWhere({ function: 'GENERALIST' }).AND).toEqual([{ jobIntent: 'UNSURE' }])
  })

  it('graduation years run four ahead and five back', () => {
    const now = new Date('2026-12-21T00:00:00Z')
    const years = gradYearOptions(now)
    expect(years[0]).toBe(2030)
    expect(years[years.length - 1]).toBe(2021)
    expect(isValidGradYear(2026, now)).toBe(true)
    expect(isValidGradYear(2015, now)).toBe(false)
  })

  it('hardest tier is the highest reached', () => {
    expect(hardestTier('EASY', 'HARD', 'MEDIUM')).toBe('HARD')
    expect(hardestTier('EASY', 'EASY', 'EASY')).toBe('EASY')
  })
})

describe('hiring outcomes', () => {
  it('accepts only the three outcomes', () => {
    expect(isHiringOutcome('HIRED')).toBe(true)
    expect(isHiringOutcome('REJECTED')).toBe(false)
  })

  it('summarizes count and average score per outcome', () => {
    const s = summarizeHiringOutcomes([
      { status: 'HIRED', score: 80 },
      { status: 'HIRED', score: 90 },
      { status: 'INTERVIEWED', score: null },
    ])
    expect(s.find((o) => o.status === 'HIRED')).toMatchObject({ count: 2, averageScore: 85 })
    expect(s.find((o) => o.status === 'INTERVIEWED')).toMatchObject({ count: 1, averageScore: null })
    expect(s.find((o) => o.status === 'PERFORMING')).toMatchObject({ count: 0, averageScore: null })
  })
})

describe('contest brief', () => {
  const brief = {
    brief: 'Our churn rose last quarter.',
    deliverable: 'A one-page memo.',
    timeGuide: 'About 60 minutes',
    criteria: [
      { name: 'Finds the cause', weight: 60, lookFor: 'Ties churn to the price change.' },
      { name: 'Clear recommendation', weight: 40, lookFor: 'One action with a reason.' },
    ],
    strongAnswer: ['Names the price change.'],
  }

  it('scales weights to 100 and keeps their proportions', () => {
    const w = normalizeWeights([{ weight: 3 }, { weight: 1 }])
    expect(w.map((c) => c.weight)).toEqual([75, 25])
    const thirds = normalizeWeights([{ weight: 1 }, { weight: 1 }, { weight: 1 }])
    expect(thirds.reduce((a, c) => a + c.weight, 0)).toBe(100)
    expect(normalizeWeights([{ weight: 0 }, { weight: 0 }]).map((c) => c.weight)).toEqual([50, 50])
  })

  it('works out the total from the approved weights, not the model', () => {
    expect(
      weightedContestScore(brief.criteria, [
        { name: 'finds the cause', score: 100 },
        { name: 'Clear recommendation', score: 50 },
      ])
    ).toBe(80)
    expect(weightedContestScore(brief.criteria, [{ name: 'x', score: 200 }, { name: 'y', score: -5 }])).toBe(60)
  })

  it('rejects a brief with too few criteria or empty fields', () => {
    expect(contestBriefSchema.safeParse(brief).success).toBe(true)
    expect(contestBriefSchema.safeParse({ ...brief, criteria: brief.criteria.slice(0, 1) }).success).toBe(false)
    expect(parseStoredBrief({ ...brief, brief: '' })).toBeNull()
    expect(parseStoredBrief(null)).toBeNull()
  })
})
