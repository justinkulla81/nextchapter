import { describe, it, expect } from 'vitest'
import { crmOrgName, crmOrgType, opportunityTitle, switchNextStep, boardNoteBody } from '@/lib/vision/competitor-board-crm-core'

const facts = { platform: 'Getro (Findem)', url: 'https://jobs.example.org', jobCount: 1200, employerCount: 80, states: ['OH'], checkedAt: new Date('2026-12-10T18:00:00Z'), boardsPage: 'https://launchyournextchapter.com/support/admin/vision/competitors/boards' }

describe('competitor board CRM wording', () => {
  it('takes the name before a bracketed note', () => {
    expect(crmOrgName('Campus Tulsa (national internships)')).toBe('Campus Tulsa')
    expect(crmOrgName('Flint & Genesee Group')).toBe('Flint & Genesee Group')
  })
  it('calls public bodies government, chambers and the rest nonprofit', () => {
    expect(crmOrgType('Dublin-Laurens County Development Authority')).toBe('GOVERNMENT')
    expect(crmOrgType('Fayette County Chamber of Commerce')).toBe('NONPROFIT')
    expect(crmOrgType('Careers NWA')).toBe('NONPROFIT')
  })
  it('writes the opportunity and note', () => {
    expect(opportunityTitle('Careers NWA', 'Getro (Findem)')).toBe('Careers NWA: switch their Getro (Findem) job board to NextChapter')
    expect(switchNextStep(facts)).toContain('lists 1,200 jobs from 80 employers')
    expect(switchNextStep(facts)).toContain('carries in OH')
    const body = boardNoteBody(facts)
    expect(body).toContain('read 2026-12-10')
    expect(body).toContain('Covers: OH.')
  })
  it('says the employer count is unknown when jobs were read but no employers', () => {
    expect(switchNextStep({ ...facts, employerCount: 0, states: [] })).toContain('from an unknown number of employers')
    expect(switchNextStep({ ...facts, employerCount: 0, states: [] })).toContain('their region')
    expect(boardNoteBody({ ...facts, jobCount: 0, employerCount: 0 })).toContain('0 jobs from 0 employers')
  })
  it('puts the comparison with our jobs in the next step and the note', () => {
    const f = { ...facts, ourJobCount: 8056, ourEmployerJobCount: 1200 }
    expect(switchNextStep(f)).toContain('NextChapter carries 8,056 jobs in OH, 1,200 of them from employers on their board.')
    expect(boardNoteBody(f)).toContain('NextChapter carries 8,056 jobs in OH (1,200 from employers on their board).')
    expect(switchNextStep({ ...facts, ourJobCount: null })).not.toContain('NextChapter carries 8,056')
  })
})
