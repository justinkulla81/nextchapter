import { describe, expect, it } from 'vitest'
import { regionalInternship, regionalJudge, regionalJudgeNoInterns, regionalTitleLevel, regionalWorthPrivate, regionalWorthPrivateNoInterns, regionalWorthPublic } from '@/lib/jobs/regional-screen'
import { isInternshipJob } from '@/lib/jobs/work-type'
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

describe('regional screen: professional internships and co-ops come in, typed as internships', () => {
  it.each([
    'Finance Intern',
    'Summer 2027 Accounting Internship',
    'Software Engineering Intern',
    'IT Intern - Louisville',
    'Data Analytics Intern',
    'Marketing Internship (Summer)',
    'Human Resources Intern',
    'Engineer Co-Op',
    'Mechanical Engineering Co-op (Spring 2027)',
    'Supply Chain Intern',
    'Pharmacy Intern',
    'Cybersecurity Intern',
    'Intern, Corporate Communications',
    'Technology Internship – Summer 2027',
    'Property & Casualty Intern',
    'Respiratory Therapy Intern, Jewish Hospital, PRN',
  ])('%s', (title) => {
    expect(screenImportedJob(title, 'Louisville, KY').keep).toBe(false) // the national import screen still drops it
    expect(regionalInternship(title)).toBe(true)
    expect(regionalWorthPrivate(title)).toBe(true)
    expect(regionalWorthPublic(title)).toBe(true)
    const v = regionalJudge(job(title, { employer: 'Humana' }), now)
    expect(v).toEqual({ keep: true, level: 'ENTRY_IC', location: 'Louisville, KY', employmentType: 'internship' })
    // Stored with that type, every member surface drops it.
    expect(isInternshipJob({ title, employmentType: 'internship' })).toBe(true)
  })

  it('keeps a part-time internship (internships are often part-time by type)', () => {
    expect(regionalJudge(job('Finance Intern', { employer: 'Humana', employmentType: 'part_time' }), now)).toMatchObject({ keep: true, employmentType: 'internship' })
  })

  it('still drops an old listing, an unknown employer and a non-US one', () => {
    expect(regionalJudge(job('Finance Intern', { employer: 'Humana', postedAt: new Date('2025-06-01') }), now)).toEqual({ keep: false, reason: 'old' })
    expect(regionalJudge(job('Finance Intern', { employer: 'Finance Intern' }), now)).toEqual({ keep: false, reason: 'screen' })
    expect(regionalJudge(job('Finance Intern', { employer: 'Humana', location: 'Toronto, ON, Canada' }), now)).toMatchObject({ keep: false })
  })

  it('leaves other metros without internships', () => {
    expect(regionalJudgeNoInterns(job('Finance Intern', { employer: 'Humana' }), now)).toEqual({ keep: false, reason: 'screen' })
    expect(regionalWorthPrivateNoInterns('Finance Intern')).toBe(false)
  })
})

describe('regional screen: hourly, frontline, clerical and student-worker internships stay out', () => {
  it.each([
    'Intern',
    'Summer Intern',
    'Retail Store Intern',
    'Warehouse Intern',
    'Administrative Assistant Intern',
    'Office Clerk Intern',
    'Front Desk Intern',
    'Camp Counselor Intern',
    'Recreation Intern',
    'Maintenance Intern',
    'Food Service Intern',
    'Student Worker - Library',
    'Student Nurse Extern',
    'Patient Care Technician Intern',
    'Seasonal Grounds Intern',
    'Part-Time Marketing Intern',
    'STR MGMT/LEADERSHIP ESSENTALS INTERN',
    'Internship Program Manager',
    'Co-op Marketing Manager',
  ])('%s', (title) => {
    expect(regionalInternship(title)).toBe(false)
    expect(regionalJudge(job(title, { employer: 'Humana' }), now)).toEqual(judge(job(title, { employer: 'Humana' }), now))
  })
})
