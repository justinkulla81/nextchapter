import { describe, expect, it } from 'vitest'
import { cohortCsv, groupPeople, summarizeCohort, type CohortSessionRow } from '@/lib/crucible/partners/cohort-report'
import { DOL_AREAS, DOL_PRINCIPLES } from '@/lib/crucible/partners/dol-framework'
import { WORKSPACES } from '@/lib/higher-ed/workspaces'

const base = (over: Partial<CohortSessionRow>): CohortSessionRow => ({
  id: 'x',
  cohortId: 'c1',
  retryOfId: null,
  email: null,
  leaderboardDisplayName: null,
  startedAt: new Date('2026-12-01T00:00:00Z'),
  completedAt: null,
  score: null,
  variant: 'BUSINESS',
  qaTier: 'EASY',
  qaScenarioId: null,
  selectedOptionIds: [],
  verdict: null,
  qaReason: null,
  promptScore: null,
  promptTier: 'EASY',
  datasetScore: null,
  datasetTier: 'EASY',
  resultsScore: null,
  fluencyScore: null,
  aiTools: null,
  aiChatCount: 0,
  clarityScores: null,
  lessonCompletedAt: null,
  employedReportedAt: null,
  outcomes: [],
  ...over,
})

describe('NEN partner cohort report', () => {
  const rows: CohortSessionRow[] = [
    // Person A: 60, lesson, retake 82, hired by an employer.
    base({ id: 'a1', email: 'a@example.com', score: 60, completedAt: new Date('2026-12-01T01:00:00Z'), lessonCompletedAt: new Date('2026-12-01T02:00:00Z'), verdict: 'BLOCK', aiChatCount: 2 }),
    base({ id: 'a2', retryOfId: 'a1', email: 'a@example.com', startedAt: new Date('2026-12-01T03:00:00Z'), score: 82, completedAt: new Date('2026-12-01T04:00:00Z'), verdict: 'BLOCK', outcomes: ['HIRED'] }),
    // Person B: finished 70, self-reported a job.
    base({ id: 'b1', email: 'b@example.com', score: 70, completedAt: new Date('2026-12-02T01:00:00Z'), verdict: 'SHIP', employedReportedAt: new Date() }),
    // Person C: started, never finished.
    base({ id: 'c1', email: 'c@example.com' }),
  ]
  const people = groupPeople(rows)

  it('treats a retake chain as one person', () => {
    expect(people).toHaveLength(3)
    const a = people.find((p) => p.email === 'a@example.com')!
    expect(a.attempts).toBe(2)
    expect(a.firstScore).toBe(60)
    expect(a.bestScore).toBe(82)
    expect(a.badge).toBe(true)
    expect(a.before).toBe(60)
    expect(a.after).toBe(82)
    expect(a.employed).toBe('employer-reported')
    // The lesson was on the first attempt and AI was used there; both still count on the retake.
    expect(a.areas.understand).toBe(true)
    expect(a.areas.explore).toBe(true)
  })

  it('summarizes completion, gains and jobs', () => {
    const s = summarizeCohort(people)
    expect(s.started).toBe(3)
    expect(s.finished).toBe(2)
    expect(s.completionRate).toBe(67)
    expect(s.badges).toBe(1)
    expect(s.gains).toMatchObject({ pairs: 1, averageBefore: 60, averageAfter: 82, averageGain: 22, improved: 1 })
    expect(s.employed).toBe(2)
    expect(s.employedSelf).toBe(1)
    expect(s.employedByEmployer).toBe(1)
    expect(s.areas.understand.unit).toBe('share')
    expect(s.areas.direct.unit).toBe('score')
  })

  it('handles an empty group', () => {
    const s = summarizeCohort([])
    expect(s.started).toBe(0)
    expect(s.completionRate).toBeNull()
    expect(s.gains.averageGain).toBeNull()
  })

  it('writes a safe CSV', () => {
    const evil = groupPeople([base({ id: 'e1', leaderboardDisplayName: '=HYPERLINK("x")', email: 'e@example.com', score: 50 })])
    const csv = cohortCsv(evil, new Map([['c1', 'Spring, 2027']]))
    const [header, line] = csv.split('\n')
    expect(header.split(',')).toContain('skill_gain')
    expect(line.startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true)
    expect(line).toContain('"Spring, 2027"')
  })
})

describe('DOL AI Literacy mapping', () => {
  it('covers the five content areas and seven principles', () => {
    expect(DOL_AREAS.map((a) => a.number)).toEqual([1, 2, 3, 4, 5])
    expect(DOL_PRINCIPLES).toHaveLength(7)
    for (const a of DOL_AREAS) expect(a.inNen.length).toBeGreaterThan(0)
  })
})

describe('portal tabs', () => {
  it('adds the AI skills challenge to Talent Hub and Career Services', () => {
    for (const key of ['hub', 'career']) {
      const ws = WORKSPACES.find((w) => w.key === key)!
      expect(ws.tabs.some((t) => t.key === 'nen')).toBe(true)
    }
  })
})
