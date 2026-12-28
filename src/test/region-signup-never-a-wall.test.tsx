import { describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { createElement } from 'react'

// A job reached from a region board shows the board's one sign-up, and Apply is a plain link to the employer: no sign-up first.
vi.mock('@/components/regions/region-arrival', () => ({
  useRegionArrival: () => ({ region: 'louisville-ky', query: 'county=21111', label: 'Jefferson' }),
  useRefTag: () => null,
  keepRefTag: () => {},
  cameFromRegionBoard: () => true,
}))
vi.mock('@/lib/regions/region-signup-actions', () => ({ saveRegionSignup: async () => undefined }))
vi.mock('@/lib/leads/apply-save', () => ({ saveAppliedJob: async () => undefined }))
vi.mock('posthog-js', () => ({ default: { capture: () => {} } }))
vi.mock('@/lib/posthog/client', () => ({ posthog: { capture: () => {} } }))

import { ApplyAndSave } from '@/components/jobs/ApplyAndSave'

describe('never a wall', () => {
  it('a job from the region board has the Apply link before any sign-up, and the one sign-up form', () => {
    const html = renderToString(createElement(ApplyAndSave, { jobId: 'cjob123456', company: 'Acme', jobTitle: 'Engineer', industry: null, applyUrl: 'https://careers.acme.example/apply/1', emailOn: true, reminderOn: true }))
    expect(html).toContain('href="https://careers.acme.example/apply/1"')
    expect(html).toContain('Apply on employer site')
    expect(html).toContain('may follow up with me')
    expect(html).toContain('name="jobId" value="cjob123456"')
    expect(html).not.toContain('Save this job</button>')
  })
})
