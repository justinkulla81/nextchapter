import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { buildTitleIndex } from '@/lib/careers/title-match'
import { classifyJobTitle, cleanJobTitle, ruleSoc, titleVariants } from '@/lib/jobs/soc-fill'
import edu from '@/lib/rankings/data/occupation-education.json'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const index = buildTitleIndex(
  [
    { socCode: '13-2011.00', title: 'Accountants and Auditors' },
    { socCode: '11-2021.00', title: 'Marketing Managers' },
    { socCode: '15-1252.00', title: 'Software Developers' },
    { socCode: '13-2051.00', title: 'Financial and Investment Analysts' },
    { socCode: '11-1021.00', title: 'General and Operations Managers' },
  ],
  [
    { socCode: '13-2011.00', title: 'Accountant' },
    { socCode: '11-2021.00', title: 'Marketing Manager' },
    { socCode: '15-1252.00', title: 'Software Engineer' },
    { socCode: '15-1252.00', title: 'Full Stack Software Engineer' },
    { socCode: '13-2051.00', title: 'Financial Analyst' },
    { socCode: '11-1021.00', title: 'General Manager' },
  ]
)

describe('cleanJobTitle and titleVariants', () => {
  it('drops school year, job id, start time, shift times and starred notes', () => {
    expect(cleanJobTitle('Math Teacher - Valley High School (2026-2027) Job ID: 39566 Start Time 8:40AM')).toBe('Math Teacher - Valley High School')
    expect(cleanJobTitle('RN, 5LMRS Advanced Cardiac PCU, 6:45p-7:15a *Commitment Programs Available*')).toBe('RN, 5LMRS Advanced Cardiac PCU,')
    expect(cleanJobTitle('38716 - Librarian - Wellington Elementary School (2025-2026) - Start Time 9:40')).toBe('Librarian - Wellington Elementary School -')
    expect(cleanJobTitle('Science Teacher &#8211; Johnson Traditional Middle School')).toBe('Science Teacher – Johnson Traditional Middle School')
  })

  it('tries the whole title, then its parts, then the part before a comma', () => {
    expect(titleVariants('Business Applications Director | Schulte Hospitality Group')).toEqual([
      'Business Applications Director | Schulte Hospitality Group',
      'Business Applications Director',
      'Schulte Hospitality Group',
    ])
    expect(titleVariants('Reimbursement - Accountant | Analyst')).toContain('Accountant')
  })
})

describe('ruleSoc', () => {
  const cases: [string, string | null][] = [
    ['RN, 7W GI Specialty Mixed Acuity Unit, 7p-7a', '29-1141'],
    ['Patient Navigator - RN, 7W Pediatric Oncology, Days', '29-1141'],
    ['Home Health Registered Nurse', '29-1141'],
    ['Nurse Practitioner', '29-1171'],
    ['Nurse Manager, Cardiac ICU', '11-9111'],
    ['Nursing Assistant', null],
    ['Staff Physician', '29-1229'],
    ['Primary Care Physician', '29-1215'],
    ['OBGYN Physician', '29-1218'],
    ['Division Chief, Pediatric Cardiology- University of Louisville', null],
    ['Physician Assistant - Orthopedics', '29-1071'],
    ['Physician Recruiter', null],
    ['Coding Auditor, Revenue Integrity/Coding Physician Services', null],
    ['Inpatient Pharmacist, 1st/2nd Shift', '29-1051'],
    ['Registered Dietitian, Norton Children\'s Medical Group - Novak Center, Days 8a-430p', '29-1031'],
    ['Registered Radiology Technologist, Days - Shifts Vary', '29-2034'],
    ['Pediatric Audiologist', '29-1181'],
    ['Math Teacher - Valley High School (2026-2027) Job ID: 39566 Start Time 8:40AM', '25-2031'],
    ['Science Teacher – Ramsey Middle School (2026-2027) - JOB ID 41193 - Start Time 7:30 a.m.', '25-2022'],
    ['8th Grade ELA Teacher', '25-2022'],
    ['ECE (MSD) Teacher - Binet School (2026-2027) Job ID: 41382 Start Time 7:30AM', '25-2059'],
    ['ECE (LBD) Teacher - Valley High School (2026-2027)', '25-2058'],
    ['CTE: Allied Health Teacher - Iroquois High School (2026-2027)', '25-2032'],
    ['Teacher Assistant - Elementary', null],
    ['Assistant Principal - High School', '11-9032'],
    ['Elementary School Principal', '11-9032'],
    ['Principal Engineer, Core Platform Engineering', null],
    ['38716 - Librarian - Wellington Elementary School (2025-2026) - Start Time 9:40', '25-4022'],
    ['Elementary School Counselor', '21-1012'],
    ['Senior Software Engineer', null],
  ]
  it.each(cases)('%s -> %s', (title, soc) => expect(ruleSoc(title)).toBe(soc))

  it('uses only codes the BLS education list has, so every rule has a title and a degree level', () => {
    const occ = (edu as { occupations: Record<string, unknown> }).occupations
    const source = readFileSync(join(process.cwd(), 'src/lib/jobs/soc-fill.ts'), 'utf8')
    const codes = [...source.matchAll(/'(\d{2}-\d{4})'/g)].map((m) => m[1])
    expect(codes.length).toBeGreaterThan(40)
    for (const c of codes) expect(occ[c], c).toBeDefined()
  })
})

describe('classifyJobTitle', () => {
  it('takes a rule first, with the BLS title', () => {
    expect(classifyJobTitle(index, 'RN, PICU, 7a-7p')).toEqual({ socCode: '29-1141.00', socTitle: 'Registered nurses', how: 'rule' })
  })

  it('matches the title or one of its parts exactly', () => {
    expect(classifyJobTitle(index, 'Senior Full Stack Software Engineer')).toMatchObject({ socCode: '15-1252.00', how: 'exact' })
    expect(classifyJobTitle(index, 'Reimbursement - Accountant | Analyst')).toMatchObject({ socCode: '13-2011.00', how: 'exact' })
    expect(classifyJobTitle(index, 'General Manager-Power Systems Division')).toMatchObject({ socCode: '11-1021.00' })
  })

  it('leaves a title it cannot place', () => {
    expect(classifyJobTitle(index, 'Portfolio Enablement Lead')).toBeNull()
    expect(classifyJobTitle(index, '')).toBeNull()
  })
})

describe('ruleSoc, clinicians and school staff the first pass got wrong', () => {
  it.each([
    ['Hospitalist APP - Louisville, KY (ARPN Acute Care)', '29-1171'],
    ['Nocturnist Hospitalist PA- Louisville, KY', '29-1071'],
    ['Certified Nurse Midwife - Downtown', '29-1161'],
    ["Certified Surgical First Assist, Women's Hospitalist, 8a-4:30p", '29-9093'],
    ['District Wide Supervisor ECE - Required Certificates/License', null],
    ['ECE Implementation Coach – Olmsted Academy South', '25-9031'],
  ])('%s -> %s', (title, soc) => expect(ruleSoc(title)).toBe(soc))
})
