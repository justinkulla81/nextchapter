import { describe, expect, it } from 'vitest'
import { firstOffice, signalsPart, type CollegeSignalFact } from '@/lib/workforce/college-signals'
import { interestSignals, scoreCollege, type ScoreInput } from '@/lib/workforce/college-score'

const sig = (kind: string, sourceKey: string, extra: Partial<CollegeSignalFact> = {}): CollegeSignalFact =>
  ({ kind, sourceKey, label: `${kind} ${sourceKey}`, amount: null, value: null, ...extra })

describe('prospect signals', () => {
  it('scores a small, shrinking college with a Lilly AI grant and a lifetime career promise near the top', () => {
    const notes: string[] = []
    const p = signalsPart([
      sig('AI_GRANT', 'list:Lilly Endowment AIHE implementation grants', { amount: 5e6 }),
      sig('LIFETIME_CAREER', 'research:x'),
      sig('ENROLLMENT_CHANGE', 'scorecard', { value: -0.25 }),
      sig('OPERATING_DEFICIT', 'ipeds', { value: 0.08 }),
    ], { interestSignals: [], size: 2 }, notes)
    expect(p).toEqual({ ai: 7, alumni: 5, pressure: 7, total: 19 })
    expect(notes).toContain('Lilly Endowment AI grant')
  })
  it('counts research-only NSF AI awards for little and teaching or workforce awards for more', () => {
    const research = signalsPart([sig('AI_GRANT', 'nsf', { value: 0, detail: { awards: 2, eduAwards: 0 } })], { interestSignals: [], size: 4 }, [])
    const teaching = signalsPart([sig('AI_GRANT', 'nsf', { value: 1, detail: { awards: 2, eduAwards: 1 } })], { interestSignals: [], size: 4 }, [])
    expect(research.ai).toBe(2)
    expect(teaching.ai).toBe(5)
  })
  it('gives nothing for growth or for no signals', () => {
    expect(signalsPart([sig('ENROLLMENT_CHANGE', 'scorecard', { value: 0.12 })], { interestSignals: [], size: 5 }, []).total).toBe(0)
  })
  it('reads a lifetime promise on a college’s own pages', () => {
    expect(interestSignals(['Career help for alumni, whether you graduated last year, 5 years ago, or 50 years ago.'])).toContain('lifetimeCareer')
    expect(interestSignals(['Alumni enjoy lifetime career services at no charge.'])).toContain('lifetimeCareer')
  })
})

describe('the office to start with', () => {
  it('is the provost where a Lilly grant is', () => {
    expect(firstOffice({ sector: 2, carnegie: 21, size: 2, signals: [sig('AI_GRANT', 'list:Lilly Endowment AIHE implementation grants')], contacts: [] }).office).toMatch(/Provost/)
  })
  it('is the top at a small private college, naming the career director when known', () => {
    const f = firstOffice({ sector: 2, carnegie: 21, size: 2, signals: [], contacts: [{ role: 'career', name: 'Jane Roe', title: 'Director of Career Services' }] })
    expect(f.office).toMatch(/President or provost/)
    expect(f.person).toBe('Jane Roe, Director of Career Services')
  })
  it('is continuing education at a large research university', () => {
    expect(firstOffice({ sector: 1, carnegie: 15, size: 5, signals: [], contacts: [], hasExecEd: true }).office).toMatch(/executive education/)
  })
  it('is academic affairs at a regional public', () => {
    expect(firstOffice({ sector: 1, carnegie: 18, size: 3, signals: [], contacts: [] }).office).toMatch(/academic affairs/)
  })
})

describe('the score with signals', () => {
  const base: ScoreInput = { sector: 2, carnegie: 21, size: 2, admitRate: 0.7, interestSignals: [], contacts: [], areaJobsLost: 0 }
  it('is unchanged when no signals were loaded', () => {
    expect(scoreCollege({ ...base, signals: null }).score).toBe(scoreCollege(base).score)
    expect(scoreCollege(base).parts.signals).toBeUndefined()
  })
  it('lifts a college with strong signals above the same college without them, and names a first office', () => {
    const none = scoreCollege({ ...base, signals: [] })
    const strong = scoreCollege({ ...base, signals: [sig('AI_GRANT', 'list:Lilly Endowment AIHE implementation grants'), sig('LIFETIME_CAREER', 'research:x'), sig('ENROLLMENT_CHANGE', 'scorecard', { value: -0.3 })] })
    expect(strong.score).toBeGreaterThan(none.score + 25)
    expect(strong.parts.startWith?.office).toMatch(/Provost/)
    expect(strong.score).toBeLessThanOrEqual(100)
  })
})
