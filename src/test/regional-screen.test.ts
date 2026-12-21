import { describe, expect, it } from 'vitest'
import { regionalJudge, regionalTitleLevel, regionalWorthPrivate, regionalWorthPublic } from '@/lib/jobs/regional-screen'
import { judge, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'

const now = new Date('2026-12-10T00:00:00Z')
const job = (title: string, extra: Partial<FeedPosting> = {}): FeedPosting => ({
  title, employer: 'Norton Healthcare', location: 'Louisville, KY', state: 'KY', description: 'A full-time role.', postedAt: new Date('2026-12-01'),
  employmentType: 'full_time', salaryMin: null, salaryMax: null, ...extra,
})

describe('regional screen: full-time clinical practitioners come in', () => {
  it.each([
    ['Registered Nurse - ICU', 'EARLY_IC'],
    ['RN, Oncology Unit, 7p-7a', 'EARLY_IC'],
    ['Nurse Case Manager II', 'EARLY_IC'],
    ['Nurse Practitioner', 'MID_IC'],
    ['APRN Nocturnist Hospitalist', 'MID_IC'],
    ['Physician - Primary Care - Shelbyville, KY', 'MID_IC'],
    ['Psychologist', 'MID_IC'],
    ['Clinical Pharmacist', 'MID_IC'],
    ['Physical Therapist', 'EARLY_IC'],
    ['Occupational Therapist', 'EARLY_IC'],
    ['Social Worker/Therapist - Adults West', 'EARLY_IC'],
    ['Licensed Clinical Social Worker', 'EARLY_IC'],
    ['Medical Technologist', 'EARLY_IC'],
    ['Registered Dietitian', 'EARLY_IC'],
  ])('%s', (title, level) => {
    expect(screenImportedJob(title, 'Louisville, KY').keep).toBe(true) // Phase 1 (2026-12-19): the import screen takes it too
    expect(regionalTitleLevel(title)).toBe(level)
    expect(regionalWorthPrivate(title)).toBe(true)
    const v = regionalJudge(job(title), now)
    expect(v).toEqual({ keep: true, level, location: 'Louisville, KY' })
  })
})

describe('regional screen: misread professional titles come in', () => {
  it.each([
    ['Banking Officer- Full-Time- Louisville, KY', 'EARLY_IC'],
    ['Business Banking Officer - Shepherdsville', 'EARLY_IC'],
    ['Facilities Engineer, Ford Energy', 'EARLY_IC'],
    ['Underbody Plant Vehicle Team Engineer', 'EARLY_IC'],
    ['Finance Supervisor, Ford Energy', 'MANAGER'],
    ['Supervisor - Production Engineering', 'MANAGER'],
    ['Quality Engineering Specialist (LAP)', 'EARLY_IC'],
  ])('%s', (title, level) => {
    expect(screenImportedJob(title, 'Louisville, KY').keep).toBe(true) // Phase 1 (2026-12-19): the import screen takes it too
    expect(regionalTitleLevel(title)).toBe(level)
    expect(regionalJudge(job(title, { employer: 'Ford Motor Company' }), now)).toMatchObject({ keep: true, level })
  })
})

describe('regional screen: part-time, PRN, support and frontline jobs stay out', () => {
  it.each([
    'RN, Oncology Unit, 7p-7a (Part-time)',
    'Registered Nurse PRN',
    'Family Nurse Practitioner - Eval (PRN)',
    'Nursing Assistant',
    'Patient Care Technician',
    'LPN - Long Term Care',
    'Pharmacy Technician',
    'Nuclear Med Tech Team Lead',
    'Student Nurse Extern',
    'Engineer Co-Op',
    'Maintenance Technician',
    'Sr Production Supervisor',
    'Restaurant Manager - Guy Fieri\'s Smokehouse',
    'Kitchen Manager',
    'Manufacturing Security Officer, Ford Energy',
    'Part-Time Public Safety Officer',
    'Cook',
    'Sales & Service Representative - Charlestown Rd',
  ])('%s', (title) => {
    expect(regionalTitleLevel(title)).toBeNull()
    expect(regionalJudge(job(title), now)).toEqual(judge(job(title), now))
  })

  it('keeps out a clinical title whose posting says part-time', () => {
    expect(regionalJudge(job('Registered Nurse', { employmentType: 'part_time' }), now)).toEqual({ keep: false, reason: 'screen' })
  })

  it('keeps out a listing more than a year old', () => {
    expect(regionalJudge(job('Registered Nurse', { postedAt: new Date('2025-06-01') }), now)).toEqual({ keep: false, reason: 'old' })
  })

  it('leaves the import screen as it is for jobs it keeps', () => {
    expect(regionalJudge(job('Staff Accountant'), now)).toEqual(judge(job('Staff Accountant'), now))
  })
})

describe('regional worth: the government title list only on public boards', () => {
  it('fetches a private professional title the government list skips', () => {
    expect(regionalWorthPrivate('Senior Technical Security Product Owner')).toBe(true)
    expect(regionalWorthPublic('Senior Technical Security Product Owner')).toBe(false)
  })
  it('lets the clinical titles in on both', () => {
    expect(regionalWorthPublic('Registered Nurse')).toBe(true)
    expect(regionalWorthPrivate('Registered Nurse')).toBe(true)
  })
})
