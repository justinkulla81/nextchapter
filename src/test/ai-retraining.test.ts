import { describe, expect, it } from 'vitest'
import { buildAiWorkforce, nextStepFor, pickRetraining, memberNextStep, affectedFromPattern, aiAnnualFigures, isWhiteCollar, PAY_MIN_PER_SIDE, type CatalogItem } from '@/lib/workforce/ai-retraining'
import { pickHomeNote } from '@/lib/redesign/home-note'
import { shareableSummary } from '@/lib/workforce/rapid-onboarding-shared'
import type { ExposureMap } from '@/lib/skills/ai-exposure'

const EXPO: ExposureMap = new Map([
  ['13-2011', { title: 'Accountants and Auditors', score: 0.35 }],
  ['13-2051', { title: 'Financial and Investment Analysts', score: 0.57 }],
  ['11-1021', { title: 'General and Operations Managers', score: 0.14 }],
  ['13-1031', { title: 'Claims Adjusters', score: 0.08 }],
  ['43-4051', { title: 'Customer Service Representatives', score: 0.7 }],
])
const CATALOG: CatalogItem[] = [
  { id: 'ai', title: 'AI tools for your job', provider: 'NextChapter', hours: 6, skills: ['AI tools', 'Prompt writing'], functions: [], url: null },
  { id: 'data', title: 'Data analytics', provider: 'Online', hours: 60, skills: ['SQL', 'Excel'], functions: ['Finance', 'Operations'], url: null },
  { id: 'jobs', title: 'Job search bootcamp', provider: 'Job center', hours: 16, skills: ['Interviewing', 'Résumé writing'], functions: [], url: null },
  { id: 'long', title: 'MBA', provider: 'University', hours: 900, skills: ['Strategy'], functions: ['Finance'], url: null },
]

describe('AI and your workforce', () => {
  const base = { regionName: 'Louisville', exposure: EXPO, aiBySoc: null, aiPay: null, jobsAt: null }
  it('splits white-collar employment by exposure band, leaves out non-white-collar and unscored jobs, and names missing groups', () => {
    const a = buildAiWorkforce({
      ...base,
      oews: { year: 2025, rows: [{ soc6: '13-2011', employment: 300, median: 76000 }, { soc6: '11-1021', employment: 700, median: 89000 }, { soc6: '41-4012', employment: 5000, median: 70000 }, { soc6: '13-1082', employment: 100, median: 80000 }] },
      openBySoc: {},
    })
    expect(a.employment?.measured).toBe(1000)
    expect(a.employment?.unmeasured).toBe(100)
    expect(a.employment?.bands.high.share).toBeCloseTo(0.3)
    expect(a.employment?.bands.some.jobs).toBe(700)
    expect(a.employment?.groupsMissing).toContain('29')
    expect(a.headline?.value).toBe('30%')
    expect(a.top.map((t) => t.soc6)).not.toContain('41-4012')
  })
  it('counts AI-skill openings in the white-collar frame, keeps every occupation as a separate frame, and shows pay only with 30 a side', () => {
    const a = buildAiWorkforce({ ...base, oews: { year: 2025, rows: [] }, openBySoc: { '13-2011': 10, '43-4051': 20 }, aiBySoc: { '13-2011': { full: 8, ai: 2 }, '43-4051': { full: 10, ai: 1 } }, aiPay: { nAi: PAY_MIN_PER_SIDE - 1, medAi: 100000, nBase: 400, medBase: 80000 } })
    expect(a.openings).toMatchObject({ whiteCollar: 10, read: 8, askAi: 2, allOccupations: { open: 30, read: 18, askAi: 3 } })
    expect(a.pay).toBeNull()
    const b = buildAiWorkforce({ ...base, oews: { year: 2025, rows: [] }, openBySoc: { '13-2011': 10 }, aiPay: { nAi: 40, medAi: 110000, nBase: 400, medBase: 100000 } })
    expect(b.pay?.gapPct).toBeCloseTo(0.1)
    expect(aiAnnualFigures(b).some((f) => f.label.startsWith('Posted pay'))).toBe(true)
  })
  it('white-collar is SOC 11 to 29', () => {
    expect(isWhiteCollar('29-1141')).toBe(true)
    expect(isWhiteCollar('41-3021')).toBe(false)
    expect(isWhiteCollar('43-4051')).toBe(false)
  })
})

describe('a layoff’s next step', () => {
  it('picks local roles with open jobs, the same work or O*NET-similar, and an AI course when the role is highly exposed', () => {
    const s = nextStepFor({
      affected: [{ soc: '43-4051', share: 0.2 }, { soc: '13-1031', share: 0.1 }],
      openBySoc: { '13-1031': 20, '13-2011': 0, '11-1021': 50 },
      similar: { '43-4051': [{ soc: '13-1031', score: 0.66, shared: ['Customer service'] }, { soc: '11-1021', score: 0.5, shared: [] }] },
      exposure: EXPO,
      catalog: CATALOG,
      basis: 'industry',
    })
    expect(s.targets.map((t) => t.soc)).toEqual(['13-1031'])
    expect(s.targets[0].same).toBe(true) // 13-1031 is itself an affected role; 11-1021 is under the similarity floor
    expect(s.aiExposed).toBe(true)
    expect(s.retraining?.id).toBe('ai')
  })
  it('a course is never a job-search workshop or longer than 120 hours; a role with little exposure gets a function course or none', () => {
    expect(pickRetraining(CATALOG, { aiExposed: false, targetSocs: ['13-2011'], roleTitle: 'accountants' })?.id).toBe('data')
    expect(pickRetraining(CATALOG.filter((c) => c.id !== 'data'), { aiExposed: false, targetSocs: ['13-2011'], roleTitle: 'accountants' })).toBeNull()
  })
  it('white-collar roles come first in the affected list', () => {
    expect(affectedFromPattern([{ soc: '43-4051', share: 0.3 }, { soc: '13-1031', share: 0.1 }])[0].soc).toBe('13-1031')
  })
})

describe('the member’s next step', () => {
  const step = (soc: string) => nextStepFor({ affected: [{ soc, share: 1 }], openBySoc: { '13-2011': 9, '13-2051': 3, '13-1031': 5 }, similar: { '13-2051': [{ soc: '13-2011', score: 0.84, shared: ['Mathematics'] }] }, exposure: EXPO, catalog: CATALOG, basis: 'role', limit: 1 })
  it('offers a retraining seat as the one action when the role is highly exposed', () => {
    const n = memberNextStep(step('13-2051'), { region: 'Louisville', orgName: 'One Louisville', home: { city: 'Louisville', state: 'KY' }, startHref: (id) => `/start?o=${id}` })
    expect(n?.startHref).toBe('/start?o=ai')
    expect(n?.why).toContain('retraining seat')
    expect(n?.why).not.toContain('$')
  })
  it('otherwise points at the jobs, and is null when nothing local fits', () => {
    const n = memberNextStep(step('13-1031'), { region: 'Louisville', orgName: 'One Louisville', home: { city: 'Louisville', state: 'KY' }, startHref: () => '' })
    expect(n?.startHref).toBe('/jobs?q=claims+adjusters&loc=Louisville%2C+KY')
    expect(n?.retrainingId).toBeNull()
    expect(memberNextStep(step('11-1021'), { region: 'Louisville', orgName: 'One Louisville', home: null, startHref: () => '' })).toBeNull()
  })
  it('wins the Home note after the setup and stall notes, before the first-week step', () => {
    const base = { needsCoachingForm: false, searchStrategyIncomplete: false, reportReady: false, accountsNotConnected: false, stalledSearch: false, passiveToActive: false, gotHired: true, searchPlaybook: true }
    expect(pickHomeNote({ ...base, nextStep: true, firstWeek: { day: 1, title: 't', why: 'w', minutes: 2, cta: 'c', href: '/' } as never })).toBe('next_step')
    expect(pickHomeNote({ ...base, nextStep: true, searchStrategyIncomplete: true, firstWeek: null })).toBe('setup_strategy')
  })
})

describe('retraining seats in the rapid response summary', () => {
  it('shares counts with anything under 10 held back', () => {
    const counts = { invited: 40, opened: 30, signedUp: 20, resume: 15, plan: 12, applied: 5, hired: 1 }
    const text = shareableSummary('Acme', counts, (n) => (n < 10 ? 'Fewer than 10' : String(n)), { offered: 12, started: 4 })
    expect(text).toContain('Retraining seats offered: 12')
    expect(text).toContain('Retraining seats started: Fewer than 10')
  })
})
