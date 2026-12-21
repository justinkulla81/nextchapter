import { describe, expect, it } from 'vitest'
import { phaseOneLift as professionalLift } from '@/lib/jobs/professional-title-lift'
import { screenImportedJob } from '@/lib/jobs/import-screen'

const IN = [
  'Math Teacher', 'Special Education Teacher', '3rd GRADE TEACHER', 'School Psychologist', 'Speech-Language Pathologist', 'School Nurse (RN)',
  'Registered Nurse II - PICU', 'Clinical Oncology Pharmacist', 'Respiratory Therapist - Nights', 'Physician Assistant - Orthopaedic Surgery',
  'MRI Technologist -Nights', 'Thin Films Equipment Engineer', 'Microbiologist I', 'Paralegal - Real Estate', 'Payroll Specialist',
  'Technical Support Specialist', 'Assistant Professor of Biology', 'Librarian/Media Specialist', 'Social Worker', 'Collections Analyst',
  'Assistant/Associate/Full Professor, Organic Chemistry', 'Associate/Full Professor, Financial Economics', 'Associate or Full Professor of History',
  'Open Rank: Assistant, Associate, or Full Professor of Instruction in Industrial Engineering', 'Assistant, Associate, or Professor of Professional Practice - Accounting',
  'Molecular Pathologists #PAT056', 'Academic Physicians - Pediatric Neurologists',
]
const OUT = [
  'Teacher Assistant', 'Assistant Teacher', 'Paraprofessional', 'Long Term Substitute Teacher', 'Head Varsity Football Coach', 'Bus Driver',
  'Custodian', 'Licensed Practical Nurse', 'CNA', 'Medical Assistant - Primary Care', 'Speech Language Pathologist Assistant',
  'Loan Officer Assistant', 'Accounting Clerk II', 'Accounting Technician II', 'Stationary Engineer', 'Engineer/Journeyman',
  'Security Specialist I', 'Afterschool Program Coordinator', 'New Home Consultant', 'Preschool Teacher', 'Infant Teacher (Daycare)',
  'Pharmacy Technician', 'Camp Counselor', 'Math Tutor', 'RF Test Technician', 'Warehouse Associate I', 'Customer Service Specialist', 'Summer Analyst', 'Long Term Sub__5th Grade Teacher', 'School Nurse Substitutes', 'LTS School Nurse',
]

describe('professional titles the ladder misses (Phase 1)', () => {
  for (const t of IN) it(`takes "${t}"`, () => expect(professionalLift(t)).not.toBeNull())
  for (const t of OUT) it(`leaves out "${t}"`, () => expect(professionalLift(t)).toBeNull())
  it('passes the import screen with a level', () => {
    const v = screenImportedJob('Math Teacher', 'Denver, CO')
    expect(v.keep).toBe(true)
    expect(screenImportedJob('Bus Driver', 'Denver, CO').keep).toBe(false)
  })
})
