import { describe, expect, it } from 'vitest'
import {
  CONFIRM_AFTER_DAYS,
  applyLink,
  needsConfirm,
  orgJobData,
  payNumber,
  payPeriodOf,
  postedThroughLabel,
  publicBlocked,
  publicJobState,
  publicJobsDefault,
  sameJobKey,
  stateCode,
} from '@/lib/workforce/public-org-jobs'
import { PUBLIC_JOB_SOURCES, PUBLIC_JOB_VERIFIED_DAYS, isPublicJob, type PublicJobRow } from '@/lib/jobs/public-job-page'
import { STATE_NAMES } from '@/lib/workforce/places'

const DESC = 'Runs the month-end close for a regional manufacturer: reconciliations, accruals and the reporting package. Works with the plant controllers and the auditors. Suits someone with three or more years in accounting who wants to grow into a controller role.'
const DAY = 86_400_000

describe('public board default', () => {
  it('is on for an economic development organization and off for others, unless they chose', () => {
    expect(publicJobsDefault({ orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: {} })).toBe(true)
    expect(publicJobsDefault({ orgType: 'WORKFORCE_BOARD', enabledFeatures: {} })).toBe(false)
    expect(publicJobsDefault({ orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: { publicJobsDefault: false } })).toBe(false)
    expect(publicJobsDefault({ orgType: 'UNIVERSITY', enabledFeatures: { publicJobsDefault: true } })).toBe(true)
    expect(publicJobsDefault({ orgType: null, enabledFeatures: null })).toBe(false)
  })
  it('labels the badge', () => {
    expect(postedThroughLabel('One Louisville')).toBe('Posted through One Louisville')
  })
})

describe('what the public board needs', () => {
  it('passes a complete job', () => {
    expect(publicBlocked({ title: 'Senior Accountant', description: DESC, state: 'KY', employmentType: 'full_time' })).toBeNull()
  })
  it('says what to add', () => {
    expect(publicBlocked({ title: 'Senior Accountant', description: 'Short.', state: 'KY', employmentType: null })).toMatch(/200 characters/)
    expect(publicBlocked({ title: 'Senior Accountant', description: DESC, state: null, employmentType: null })).toMatch(/state/)
  })
  it('keeps internships off the public board, by type or title, as the allowlist does', () => {
    expect(publicBlocked({ title: 'Finance Analyst', description: DESC, state: 'KY', employmentType: 'internship' })).toMatch(/internships/)
    expect(publicBlocked({ title: 'Summer Finance Intern', description: DESC, state: 'KY', employmentType: 'full_time' })).toMatch(/internships/)
  })
})

describe('apply link', () => {
  it('keeps a web link', () => {
    expect(applyLink(' https://acme.example/jobs/1 ', 'Analyst', 'ab12cd')).toEqual({ url: 'https://acme.example/jobs/1', contactEmail: null })
  })
  it('turns an email into a unique mailto link with the job in the subject', () => {
    const r = applyLink('Jobs@Acme.example', 'Analyst', 'ab12cd')
    expect(r).toEqual({ url: 'mailto:jobs@acme.example?subject=Application%3A%20Analyst%20(ref%20ab12cd)', contactEmail: 'jobs@acme.example' })
    expect(applyLink('jobs@acme.example', 'Analyst', 'ff0000')).not.toEqual(r)
  })
  it('refuses anything else with what to do', () => {
    expect(applyLink('', 'Analyst', 'x')).toHaveProperty('error')
    expect(applyLink('ftp://acme.example', 'Analyst', 'x')).toHaveProperty('error')
    expect(applyLink('acme jobs page', 'Analyst', 'x')).toHaveProperty('error')
  })
})

describe('pay and place', () => {
  it('reads pay as typed', () => {
    expect(payNumber('$95,000')).toBe(95000)
    expect(payNumber('22.50')).toBe(22.5)
    expect(payNumber('')).toBeNull()
    expect(payNumber('lots')).toBeNaN()
    expect(payPeriodOf(22.5, 30)).toBe('hour')
    expect(payPeriodOf(55000, null)).toBe('year')
    expect(payPeriodOf(null, null)).toBeNull()
  })
  it('reads a state by code or name', () => {
    expect(stateCode('ky', STATE_NAMES)).toBe('KY')
    expect(stateCode('Kentucky', STATE_NAMES)).toBe('KY')
    expect(stateCode('Kentuck', STATE_NAMES)).toBeNull()
  })
})

describe('same job', () => {
  it('matches company, title and city, case and punctuation aside', () => {
    expect(sameJobKey('Humana Inc.', 'Senior Accountant', 'Louisville')).toBe(sameJobKey('HUMANA INC', 'senior  accountant', 'louisville'))
    expect(sameJobKey('Humana', 'Senior Accountant', 'Louisville')).not.toBe(sameJobKey('Humana', 'Senior Accountant', 'Lexington'))
  })
})

describe('the stored row', () => {
  const input = { title: 'Senior Accountant', companyName: 'Acme Co', companyId: 'c1', city: 'Louisville', state: 'KY', remote: false, url: 'https://acme.example/jobs/1', contactEmail: null, description: DESC, salaryMin: 60000, salaryMax: 75000, employmentType: 'full_time' }
  const now = new Date('2026-12-21T12:00:00Z')

  it('a public job is unscoped, allowlisted and passes the public rules once approved and confirmed', () => {
    const d = orgJobData('inst1', 'kelly@example.com', input, true, now)
    expect(d.institutionScopeId).toBeNull()
    expect(d.postedThroughInstitutionId).toBe('inst1')
    expect(d.status).toBe('pending')
    expect(PUBLIC_JOB_SOURCES as readonly string[]).toContain(d.source)
    expect(d.location).toBe('Louisville, KY')
    expect(d.payPeriod).toBe('year')
    const row = { ...d, id: 'j1', status: 'approved', archivedAt: null, closeReason: null, lastVerifiedAt: now, createdAt: now, postedAt: null, reopenCount: null, repostCount: null, directListing: false } as unknown as PublicJobRow
    expect(isPublicJob(row, +now + DAY)).toBe(true)
    // Not yet approved: not public.
    expect(isPublicJob({ ...row, status: 'pending' }, +now + DAY)).toBe(false)
  })
  it('a group-only job keeps its scope and is never public', () => {
    const d = orgJobData('inst1', 'kelly@example.com', input, false, now)
    expect(d.institutionScopeId).toBe('inst1')
    expect(d.postedThroughInstitutionId).toBe('inst1')
    expect(d.source).toBe('institution')
  })
})

describe('where a public job stands', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  const at = (days: number) => new Date(+now - days * DAY)
  const future = new Date(+now + 10 * DAY)
  it('walks review, live, confirm, hidden', () => {
    expect(publicJobState({ status: 'pending', expiresAt: future, lastVerifiedAt: null }, now)).toBe('review')
    expect(publicJobState({ status: 'rejected', expiresAt: future, lastVerifiedAt: null }, now)).toBe('declined')
    expect(publicJobState({ status: 'approved', expiresAt: future, lastVerifiedAt: at(1) }, now)).toBe('live')
    expect(publicJobState({ status: 'approved', expiresAt: future, lastVerifiedAt: at(CONFIRM_AFTER_DAYS) }, now)).toBe('confirm_soon')
    expect(publicJobState({ status: 'approved', expiresAt: future, lastVerifiedAt: at(PUBLIC_JOB_VERIFIED_DAYS + 1) }, now)).toBe('hidden_unconfirmed')
    expect(publicJobState({ status: 'approved', expiresAt: at(1), lastVerifiedAt: at(1) }, now)).toBe('expired')
  })
  it('asks for a confirmation before the board hides it', () => {
    expect(CONFIRM_AFTER_DAYS).toBeLessThan(PUBLIC_JOB_VERIFIED_DAYS)
    expect(needsConfirm('live')).toBe(false)
    expect(needsConfirm('confirm_soon')).toBe(true)
    expect(needsConfirm('hidden_unconfirmed')).toBe(true)
  })
})
