import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canScorePosting } from '@/lib/tools/resume-job-match'

// 2026-12-30: the posting sat four phone screens down and the Apply prompt opened below the résumé box, where most people missed it.
const page = readFileSync('src/app/jobs/[id]/page.tsx', 'utf8')
const apply = readFileSync('src/components/jobs/ApplyAndSave.tsx', 'utf8')

describe('public job page', () => {
  it('shows Apply, the résumé box and the posting before anything else', () => {
    const at = ['<ApplyAndSave', '<JobResumeBox', 'About the job', '<RecruiterAsk', 'id="more-at-company"', '<RankingContext'].map((s) => page.indexOf(s, page.indexOf('return (\n    <OrgBrandScope')))
    expect(at.every((i) => i > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })
  it('offers no résumé score on a cut-off posting', () => {
    expect(page).toContain('{scorable && <JobResumeBox')
    // A real one, cut with three dots by the source (2026-12-30).
    expect(canScorePosting('Senior Program Management Analyst\n...Senior Program Management AnalystAmpcus Inc. is a certified global provider of a broad range of Technology and Business consulting services. We are in search of a highly motivated candidate to join our talented team. Location: Washington, DC.Job Description:Education and...')).toBe(false)
    expect(canScorePosting('Director of Operations\nRequirements\n- SAP, Excel, SQL and Tableau\n- Six Sigma certification\n- Forecasting and budgeting\n- Supply chain and logistics leadership across several sites, with warehouse management and transportation contracts, and inventory planning')).toBe(true)
  })
  it('opens the Apply prompt as a dialog that keeps a way through to the employer', () => {
    expect(apply).toContain('<DialogPopup')
    expect(apply).toContain('No thanks, go to the employer site')
  })
})
