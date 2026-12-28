import { describe, expect, it } from 'vitest'
import { careerSystemOf, jobSystemStatus } from './career-system'
import {
  cleanBrandColor,
  cleanIntro,
  cleanLocations,
  INTRO_MAX,
  MAX_LOCATIONS,
  pickBenchmark,
  readContactLocations,
  talentMatches,
  talentOptions,
  talentOrder,
  toolAccess,
  EMPTY_TALENT_FILTER,
  type TalentPerson,
} from './pro-tools-rules'

describe('toolAccess', () => {
  it('follows the plan, and a demo previews what its plan lacks', () => {
    expect(toolAccess('HIRING', 'talent_search', false)).toBe('on')
    expect(toolAccess('FREE', 'talent_search', false)).toBe('locked')
    // Hiring Pro was folded into Hiring (owner, 2026-12-21).
    expect(toolAccess('HIRING', 'pay_data', false)).toBe('on')
    expect(toolAccess('OUTPLACEMENT', 'pay_data', false)).toBe('locked')
    expect(toolAccess('OUTPLACEMENT', 'pay_data', true)).toBe('preview')
    expect(toolAccess('ENTERPRISE', 'branded_careers', false)).toBe('on')
  })
})

describe('careerSystemOf', () => {
  it('reads Greenhouse, Lever and Ashby as connected-board feeds with discovery ids', () => {
    expect(careerSystemOf('https://boards.greenhouse.io/Acme')).toMatchObject({ kind: 'feed', system: 'greenhouse', provider: 'GREENHOUSE', boardId: 'greenhouse:acme' })
    expect(careerSystemOf('jobs.lever.co/acme-health/')).toMatchObject({ kind: 'feed', system: 'lever', boardId: 'lever:acme-health' })
    expect(careerSystemOf('https://jobs.ashbyhq.com/acme')).toMatchObject({ kind: 'feed', system: 'ashby', boardId: 'ashby:acme' })
  })
  it('reads SmartRecruiters and Workday into the board ids discovery writes', () => {
    expect(careerSystemOf('https://jobs.smartrecruiters.com/AcmeCorp/')).toMatchObject({ kind: 'board', system: 'smartrecruiters', boardId: 'smartrecruiters:acmecorp' })
    expect(careerSystemOf('https://Acme.wd5.myworkdayjobs.com/en-US/External_Careers')).toMatchObject({ kind: 'board', system: 'workday', boardId: 'workday:acme|wd5|External_Careers' })
    expect(careerSystemOf('https://acme.wd1.myworkdayjobs.com/')).toHaveProperty('error')
  })
  it('refuses any other system: post the jobs directly instead (no hand-read careers sites)', () => {
    expect(careerSystemOf('careers.acme.com/jobs')).toEqual({ error: 'We can’t read this job system automatically yet. Post your jobs directly here.' })
  })
  it('refuses what is not a link', () => {
    expect(careerSystemOf('')).toHaveProperty('error')
    expect(careerSystemOf('not a link')).toHaveProperty('error')
    expect(careerSystemOf('ftp://acme.com/jobs')).toHaveProperty('error')
  })
})

describe('careers page text', () => {
  it('cleans colours', () => {
    expect(cleanBrandColor('#1F4E79')).toBe('#1f4e79')
    expect(cleanBrandColor('abc')).toBe('#aabbcc')
    expect(cleanBrandColor('red')).toBeNull()
    expect(cleanBrandColor('')).toBeNull()
  })
  it('cleans the intro and caps it', () => {
    expect(cleanIntro('  We build   things.\n\n\n\nJoin us. ')).toBe('We build things.\n\nJoin us.')
    expect(cleanIntro('   ')).toBeNull()
    expect(cleanIntro('x'.repeat(INTRO_MAX + 50))!.length).toBe(INTRO_MAX)
  })
})

describe('locations', () => {
  it('splits, trims, drops repeats and caps the list', () => {
    expect(cleanLocations('Louisville, KY\nlouisville, ky; Lexington, KY')).toEqual(['Louisville, KY', 'Lexington, KY'])
    expect(cleanLocations('Downtown office\nAirport plant\n\n')).toEqual(['Downtown office', 'Airport plant'])
    expect(cleanLocations(Array.from({ length: 30 }, (_, i) => `Site ${i}`).join('\n'))).toHaveLength(MAX_LOCATIONS)
  })
  it('keeps colleague sites that still exist', () => {
    expect(readContactLocations({ a: 'Plant', b: 'Gone', c: 3 }, ['Plant'])).toEqual({ a: 'Plant' })
    expect(readContactLocations(null, ['Plant'])).toEqual({})
  })
})

describe('talent search', () => {
  const p = (o: Partial<TalentPerson>): TalentPerson => ({ memberId: 'm', name: 'Ann Lee', field: 'Finance', level: 'Manager', city: 'Louisville', state: 'KY', summary: null, movingHere: false, movingWhen: null, openToRelocation: false, ...o })
  it('filters by field, level, place and moving here', () => {
    expect(talentMatches(p({}), EMPTY_TALENT_FILTER)).toBe(true)
    expect(talentMatches(p({}), { ...EMPTY_TALENT_FILTER, field: 'Sales' })).toBe(false)
    expect(talentMatches(p({}), { ...EMPTY_TALENT_FILTER, level: 'Manager', place: 'louis' })).toBe(true)
    expect(talentMatches(p({ city: 'Denver', state: 'CO' }), { ...EMPTY_TALENT_FILTER, place: 'KY' })).toBe(false)
    expect(talentMatches(p({}), { ...EMPTY_TALENT_FILTER, moving: true })).toBe(false)
    expect(talentMatches(p({ city: 'Denver', state: 'CO', movingHere: true }), { ...EMPTY_TALENT_FILTER, moving: true, place: 'KY' })).toBe(true)
  })
  it('puts people moving here first and lists the options people have', () => {
    const list = [p({ name: 'Zed', movingHere: false }), p({ name: 'Bo', movingHere: true, level: 'VP', field: 'Sales' })].sort(talentOrder)
    expect(list.map((x) => x.name)).toEqual(['Bo', 'Zed'])
    expect(talentOptions(list)).toEqual({ fields: ['Finance', 'Sales'], levels: ['Manager', 'VP'] })
  })
})

describe('pickBenchmark', () => {
  const rows = [
    { fn: 'Finance', seniorityGroup: 'MANAGER', geo: 'US', p25: 80000, p50: 100000, p75: 125000, sampleSize: 900 },
    { fn: 'Finance', seniorityGroup: 'MANAGER', geo: 'KY', p25: 70000, p50: 88000, p75: 105000, sampleSize: 40 },
    { fn: 'Finance', seniorityGroup: 'MANAGER', geo: 'WY', p25: 1, p50: 2, p75: 3, sampleSize: 4 },
  ]
  it('uses the state with enough postings, else the nation', () => {
    expect(pickBenchmark(rows, 'Finance', 'MANAGER', 'KY', 15)?.geo).toBe('KY')
    expect(pickBenchmark(rows, 'Finance', 'MANAGER', 'WY', 15)?.geo).toBe('US')
    expect(pickBenchmark(rows, 'Finance', 'MANAGER', null, 15)?.geo).toBe('US')
    expect(pickBenchmark(rows, 'Sales', 'MANAGER', 'KY', 15)).toBeNull()
  })
})

describe('jobSystemStatus', () => {
  it('says what the company needs to know', () => {
    expect(jobSystemStatus(null, null, null, null)).toBe('Not connected')
    expect(jobSystemStatus('greenhouse', 'new', null, 12)).toMatch(/^12 jobs/)
    expect(jobSystemStatus('workday', 'dead', null, null)).toMatch(/couldn’t read/)
    expect(jobSystemStatus('other', null, null, null)).toMatch(/Post your jobs directly here/)
  })
})
