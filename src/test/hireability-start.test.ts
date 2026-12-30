import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inResumeBook } from '@/lib/resume/resume-book'
import { RESUME_BROWSER_MAX_BYTES, resumeFileProblem } from '@/lib/resume/upload-file'

describe('the hireability page', () => {
  it('turns away in the browser a file the host would reject (over 4.5 MB)', () => {
    expect(RESUME_BROWSER_MAX_BYTES).toBeLessThan(4_500_000)
    expect(resumeFileProblem({ name: 'cv.pdf', size: 5_000_000 })).toMatch(/over 4 MB/)
    expect(resumeFileProblem({ name: 'cv.doc', size: 1000 })).toMatch(/PDF or Word/)
    expect(resumeFileProblem({ name: 'cv.PDF', size: 0 })).toMatch(/empty/)
    expect(resumeFileProblem({ name: 'My cv.DOCX', size: 90_000 })).toBeNull()
  })
  it('starts the Résumé Book box unticked, and keeps a yes the member already gave', () => {
    const at = new Date()
    expect(inResumeBook(null)).toBe(false)
    expect(inResumeBook({ resumeBookOptIn: true, resumeBookOptInConfirmedAt: null })).toBe(false)
    expect(inResumeBook({ resumeBookOptIn: false, resumeBookOptInConfirmedAt: at })).toBe(false)
    expect(inResumeBook({ resumeBookOptIn: true, resumeBookOptInConfirmedAt: at })).toBe(true)
    // No page falls back to the column's default of true.
    for (const p of ['onboarding/hireability', 'onboarding/resume', 'dashboard/resume', 'dashboard/privacy']) {
      expect(readFileSync(`src/app/${p}/page.tsx`, 'utf8')).not.toMatch(/profile\??\.resumeBookOptIn/)
    }
  })
  it('marks the upload as résumé first, and shows the Résumé Book choice before anything is sent', () => {
    const form = readFileSync('src/components/onboarding/HireabilityUpload.tsx', 'utf8')
    expect(form).toContain('name="flow" value="hireability"')
    expect(form.indexOf('name="includeInResumeBook"')).toBeLessThan(form.indexOf("'Get my score'"))
    expect(form.indexOf('name="includeInResumeBook"')).toBeGreaterThan(0)
  })
})
