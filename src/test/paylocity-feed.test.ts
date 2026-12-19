import { describe, it, expect, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { parsePaylocityList, paylocityGuidFromPage, paylocityJobBody, paylocityJobUrl } from '@/lib/jobs/employer-site-core'
import { identifyJobSystem, READABLE_SYSTEMS } from '@/lib/vision/competitor-boards-core'
import { groupEmployerBoards } from '@/lib/jobs/competitor-board-employer-feed'

const GUID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'

const listPage = (jobs: unknown[]) => `<html><script>
  window.pageData = ${JSON.stringify({ Departments: ['All Departments'], Jobs: jobs })};
</script></html>`

const jobPage = `<html><a href="/Recruiting/Jobs/All/${GUID.toUpperCase()}">All jobs</a>
<div class="job-preview-details">
  <div class="mobile-apply-btn"><a href="/Recruiting/Jobs/Apply/42">Apply</a></div>
  <div class="vertical-padding"><div class="job-listing-header">Job Type</div><div>Full-time</div></div>
  <div class="job-listing-header">Description</div><div><p>Plan and run the month-end close for a growing manufacturer, working with the controller.</p></div>
  <div class="job-listing-header">Salary Description</div><div>$70,000 to $85,000 a year</div>
</div>
<div class="preview-bottom-apply-btn"><a href="/Recruiting/Jobs/Apply/42">Apply</a></div></html>`

describe('Paylocity pages', () => {
  it('reads the public jobs on an employer list page with their city and state', () => {
    const jobs = parsePaylocityList(listPage([
      { JobId: 42, JobTitle: 'Senior Accountant', PublishedDate: '2026-12-16T10:00:00-06:00', IsInternal: false, IsRemote: false, JobLocation: { City: 'Rockford', State: 'IL' } },
      { JobId: 43, JobTitle: 'Internal Transfer', IsInternal: true, JobLocation: { City: 'Rockford', State: 'IL' } },
      { JobId: 44, JobTitle: 'Analyst &amp; Planner', IsRemote: true, JobLocation: null },
    ]))
    expect(jobs).toEqual([
      { id: '42', title: 'Senior Accountant', location: 'Rockford, IL', postedAt: '2026-12-16T10:00:00-06:00', remote: false },
      { id: '44', title: 'Analyst & Planner', location: 'Remote, United States', postedAt: null, remote: true },
    ])
  })

  it('answers null for a page without job data', () => {
    expect(parsePaylocityList('<html>Server Error</html>')).toBeNull()
  })

  it('finds the employer guid and the job text on a job page', () => {
    expect(paylocityGuidFromPage(jobPage)).toBe(GUID)
    const body = paylocityJobBody(jobPage)
    expect(body?.jobType).toBe('Full-time')
    expect(body?.html).toContain('month-end close')
    expect(body?.html).toContain('$70,000 to $85,000')
    expect(body?.html).not.toContain('Apply</a>')
    expect(body?.html).not.toMatch(/<div\s*$/)
  })
})

describe('Paylocity links', () => {
  it('keys a list link by the company guid, and a job link by the job until it is read', () => {
    expect(identifyJobSystem(`https://recruiting.paylocity.com/Recruiting/Jobs/All/${GUID}`)).toEqual({ system: 'paylocity', key: GUID })
    expect(identifyJobSystem('https://recruiting.paylocity.com/Recruiting/Jobs/Details/4512793')).toEqual({ system: 'paylocity', key: 'job:4512793' })
    expect(identifyJobSystem('https://recruiting.paylocity.com/Recruiting/Jobs/Apply/4493248')).toEqual({ system: 'paylocity', key: 'job:4493248' })
    expect(identifyJobSystem('https://recruiting.paylocity.com/recruiting/textTermsAndFaq.htm')?.system).toBe('other')
    expect(paylocityJobUrl(42)).toBe('https://recruiting.paylocity.com/Recruiting/Jobs/Details/42')
    expect(READABLE_SYSTEMS).toContain('paylocity')
  })

  it('reads only employers keyed by guid', () => {
    const g = groupEmployerBoards([
      { name: 'Acme Tool', system: 'paylocity', systemKey: GUID, states: ['IL'] },
      { name: 'Not yet keyed', system: 'paylocity', systemKey: 'job:4512793', states: ['IL'] },
    ])
    expect(g.paylocity).toEqual([{ guid: GUID, employer: 'Acme Tool', place: 'United States', states: ['IL'] }])
  })

  it('leaves Dayforce unread', () => {
    expect(identifyJobSystem('https://jobs.dayforcehcm.com/en-US/acme/CANDIDATEPORTAL/jobs/6290')?.system).toBe('other')
  })
})
