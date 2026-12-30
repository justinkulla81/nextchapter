import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RESUME_BROWSER_MAX_BYTES, resumeFileProblem } from '@/lib/resume/upload-file'

describe('the hireability page', () => {
  it('turns away in the browser a file the host would reject (over 4.5 MB)', () => {
    expect(RESUME_BROWSER_MAX_BYTES).toBeLessThan(4_500_000)
    expect(resumeFileProblem({ name: 'cv.pdf', size: 5_000_000 })).toMatch(/over 4 MB/)
    expect(resumeFileProblem({ name: 'cv.doc', size: 1000 })).toMatch(/PDF or Word/)
    expect(resumeFileProblem({ name: 'cv.PDF', size: 0 })).toMatch(/empty/)
    expect(resumeFileProblem({ name: 'My cv.DOCX', size: 90_000 })).toBeNull()
  })
  it('marks the upload as résumé first, and shows the Résumé Book choice before anything is sent', () => {
    const form = readFileSync('src/components/onboarding/HireabilityUpload.tsx', 'utf8')
    expect(form).toContain('name="flow" value="hireability"')
    expect(form.indexOf('name="includeInResumeBook"')).toBeLessThan(form.indexOf("'Get my score'"))
    expect(form.indexOf('name="includeInResumeBook"')).toBeGreaterThan(0)
  })
})
