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
    expect(p).toEqual({ ai: 7, alumni: 6, pressure: 7, buyer: 0, layoffs: 0, reach: 0, speed: 1.5, giving: 0, aiRisk: 0, total: 21.5 })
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
  it('counts buyers of similar products most, OES and Learning House a little, other OPMs very little', () => {
    const ctx = { interestSignals: [], size: 4 }
    const product = signalsPart([sig('COMPETITOR_CUSTOMER', 'market:COMPETITOR_CUSTOMER:PeopleGrove', { detail: { vendor: 'PeopleGrove' } })], ctx, [])
    const two = signalsPart([sig('COMPETITOR_CUSTOMER', 'market:COMPETITOR_CUSTOMER:PeopleGrove', { detail: { vendor: 'PeopleGrove' } }), sig('COMPETITOR_CUSTOMER', 'market:COMPETITOR_CUSTOMER:VMock', { detail: { vendor: 'VMock' } })], ctx, [])
    const oes = signalsPart([sig('OES_LEARNING_HOUSE', 'market:OES_LEARNING_HOUSE:Learning House', { detail: { vendor: 'Learning House' } })], ctx, [])
    const opm = signalsPart([sig('OPM_PARTNER', 'market:OPM_PARTNER:2U', { detail: { vendor: '2U' } })], ctx, [])
    expect(product.buyer).toBe(2)
    expect(two.buyer).toBe(3)
    expect(oes.buyer).toBe(1.5)
    expect(opm.buyer).toBe(0.5)
  })
  it('counts layoffs nearby, the contact details we hold, and a bonus point for registered candidates', () => {
    const notes: string[] = []
    const p = signalsPart([sig('ALUMNI_ON_NEXTCHAPTER', 'market:ALUMNI_ON_NEXTCHAPTER:nextchapter', { value: 2 })],
      { interestSignals: [], size: 4, areaJobsLost: 12_000, contactQuality: 'personal', someoneInCrm: true }, notes)
    expect(p.layoffs).toBe(3)
    expect(p.reach).toBe(3)
    expect(p.total).toBe(7)
    expect(notes).toContain('ALUMNI_ON_NEXTCHAPTER market:ALUMNI_ON_NEXTCHAPTER:nextchapter')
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
  it('is workforce and continuing education at a community college', () => {
    expect(firstOffice({ sector: 4, carnegie: 2, size: 3, signals: [], contacts: [], communityCollege: true }).office).toMatch(/Workforce development/)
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
    expect(strong.score).toBeGreaterThan(none.score + 15)
    expect(strong.parts.startWith?.office).toMatch(/Provost/)
    expect(strong.score).toBeLessThanOrEqual(100)
  })
  it('ranks a community college like any other college once signals are loaded', () => {
    const cc: ScoreInput = { sector: 4, carnegie: 2, size: 3, admitRate: null, interestSignals: ['ai', 'reskilling', 'alumniCareers', 'lifelong'], contacts: [{ role: 'career', name: 'Jane Roe', title: 'Director of Career Services', email: 'jroe@cc.edu' }], areaJobsLost: 20_000 }
    expect(scoreCollege(cc).tier).toBe('C')
    const signals = [sig('AI_GRANT', 'list:Lilly Endowment AIHE implementation grants'), sig('ENROLLMENT_CHANGE', 'scorecard', { value: -0.3 }), sig('COMPETITOR_CUSTOMER', 'market:COMPETITOR_CUSTOMER:VMock', { detail: { vendor: 'VMock' } })]
    expect(scoreCollege({ ...cc, signals }).tier).not.toBe('C')
  })
  it('scores a college with contact details above the same college without them', () => {
    const withContact = scoreCollege({ ...base, signals: [], contacts: [{ role: 'career', name: 'Jane Roe', title: 'Director of Career Services', email: 'jroe@x.edu' }] })
    expect(withContact.score).toBeGreaterThan(scoreCollege({ ...base, signals: [] }).score)
    expect(withContact.parts.signals?.reach).toBe(2)
  })
  it('judges money per student, so a small college with a large endowment scores as well off', () => {
    const facts = { alumni: 7_000, expenses: 49e6, endowment: 161e6, privateGifts: 9e6, earnings10: null, employedShare10: 0.95, hasExecEd: false, hasRetraining: false }
    const small = scoreCollege({ ...base, signals: [], profile: { ...facts, enrollment: 1_000 } })
    const asTotals = scoreCollege({ ...base, signals: [], profile: facts })
    expect(small.parts.profile!).toBeGreaterThan(asTotals.parts.profile! + 1.5)
    expect(small.parts.notes).toContain('Endowment of about $161k per student')
  })
})

describe('can move fast', () => {
  it('gives a small private college the most, a large public university nothing', () => {
    expect(signalsPart([], { interestSignals: [], size: 2, sector: 2 }, []).speed).toBe(3)
    expect(signalsPart([], { interestSignals: [], size: 3, sector: 3 }, []).speed).toBe(1.5)
    expect(signalsPart([], { interestSignals: [], size: 2, sector: 1 }, []).speed).toBe(1.5)
    expect(signalsPart([], { interestSignals: [], size: 5, sector: 1 }, []).speed).toBe(0)
  })
  it('notes a college that someone on our team knows', () => {
    const notes: string[] = []
    signalsPart([{ kind: 'KNOWN_CONTACT', sourceKey: 'known:daniel', label: 'Daniel Kalef knows the provost', amount: null, value: null }], { interestSignals: [], size: 3 }, notes)
    expect(notes).toContain('Daniel Kalef knows the provost')
  })
})

describe('alumni giving and AI risk', () => {
  const ctx = { interestSignals: [], size: 2 }
  it('rewards a budget that leans on private gifts, and gives mega donors nothing', () => {
    expect(signalsPart([], { ...ctx, budget: 50e6, privateGifts: 7e6, endowment: 160e6, enrollment: 1_000 }, []).giving).toBe(3)
    expect(signalsPart([], { ...ctx, budget: 1.4e9, privateGifts: 250e6, endowment: 3e9, enrollment: 7_000 }, []).giving).toBe(0)
    expect(signalsPart([], { ...ctx, budget: 50e6, privateGifts: 1e6 }, []).giving).toBe(0)
  })
  it('scores alumni in AI-exposed fields, more when the college has a program that could help', () => {
    const topMajors = [{ field: 'Business & management', share: 0.3 }, { field: 'Computer & information sciences', share: 0.2 }, { field: 'Health professions', share: 0.2 }]
    expect(signalsPart([], { ...ctx, topMajors }, []).aiRisk).toBe(2)
    expect(signalsPart([], { ...ctx, topMajors, hasExecEd: true }, []).aiRisk).toBe(4)
    expect(signalsPart([], { ...ctx, topMajors: [{ field: 'Health professions', share: 0.8 }], hasExecEd: true }, []).aiRisk).toBe(0)
  })
  it('weighs a stated focus on alumni above other parts', () => {
    expect(signalsPart([], { interestSignals: ['alumniCareers'], size: 4 }, []).alumni).toBe(4)
    expect(signalsPart([], { interestSignals: ['lifetimeCareer', 'lifelong'], size: 4 }, []).alumni).toBe(7)
  })
})
