import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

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
    expect(page).toContain('{!excerpt && <JobResumeBox')
  })
  it('opens the Apply prompt as a dialog that keeps a way through to the employer', () => {
    expect(apply).toContain('<DialogPopup')
    expect(apply).toContain('No thanks, go to the employer site')
  })
})
