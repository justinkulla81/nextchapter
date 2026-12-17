import { describe, it, expect } from 'vitest'
import { careerSystemFromPage, identifyJobSystem, isAggregatorLink, READABLE_SYSTEMS, BARRED_SYSTEMS, READ_ELSEWHERE_SYSTEMS } from '@/lib/vision/competitor-boards-core'

describe('identifyJobSystem: systems added 2026-12-17', () => {
  it('reads BambooHR, ADP Workforce Now, PeopleAdmin, NEOGOV and the new UKG host', () => {
    expect(identifyJobSystem('https://fesslerbowman.bamboohr.com/careers/12')).toEqual({ system: 'bamboohr', key: 'fesslerbowman' })
    expect(identifyJobSystem('https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=0f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f&ccId=19000101_000001&jobId=1'))
      .toEqual({ system: 'adp', key: '0f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f|19000101_000001' })
    expect(identifyJobSystem('https://workforcenow.adp.com/some/login')?.system).toBe('other')
    expect(identifyJobSystem('https://unmc.peopleadmin.com/postings/101688')).toEqual({ system: 'peopleadmin', key: 'unmc.peopleadmin.com' })
    expect(identifyJobSystem('https://www.governmentjobs.com/careers/omaha/jobs/123')).toEqual({ system: 'neogov', key: 'omaha' })
    expect(identifyJobSystem('https://apsmedical.rec.pro.ukg.net/APS1000APSM/JobBoard/0f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f/OpportunityDetail?opportunityId=1')?.system).toBe('ukg')
  })

  it('reads BambooHR and ADP, bars PeopleAdmin, and leaves NEOGOV to its own feed', () => {
    expect(READABLE_SYSTEMS).toEqual(expect.arrayContaining(['bamboohr', 'adp']))
    expect(READABLE_SYSTEMS).not.toContain('peopleadmin')
    expect(BARRED_SYSTEMS).toContain('peopleadmin')
    expect(READ_ELSEWHERE_SYSTEMS).toContain('neogov')
  })
})

describe('isAggregatorLink', () => {
  it('flags missing links, aggregators and the board itself', () => {
    expect(isAggregatorLink(null)).toBe(true)
    expect(isAggregatorLink('https://www.linkedin.com/jobs/view/1')).toBe(true)
    expect(isAggregatorLink('https://jobs.omahachamber.org/companies/x', ['jobs.omahachamber.org'])).toBe(true)
    expect(isAggregatorLink('https://acme.wd5.myworkdayjobs.com/en-US/Careers/job/1')).toBe(false)
  })
})

describe('careerSystemFromPage', () => {
  it('takes the job system the career page lands on', () => {
    expect(careerSystemFromPage('https://boards.greenhouse.io/acme', '', 'acme.com')).toEqual({ system: 'greenhouse', key: 'acme' })
  })
  it('follows the page\'s link to a job system', () => {
    const html = '<a href="https://www.linkedin.com/company/acme">LinkedIn</a><a href="https://acme.wd5.myworkdayjobs.com/en-US/Careers">Search jobs</a>'
    expect(careerSystemFromPage('https://careers.acme.com/', html, 'acme.com')?.system).toBe('workday')
  })
  it('reads a careers host of the employer\'s own domain as its career site, and nothing else', () => {
    expect(careerSystemFromPage('https://careers.acme.com/', '<p>Jobs</p>', 'www.acme.com')?.system).toBe('careersite')
    expect(careerSystemFromPage('https://www.acme.com/careers', '<p>About us</p>', 'acme.com')).toBeNull()
    expect(careerSystemFromPage('https://careers.other.com/', '<p>Jobs</p>', 'acme.com')).toBeNull()
  })
})
