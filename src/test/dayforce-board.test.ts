import { describe, expect, it } from 'vitest'
import { dayforceBoardKey, DISCOVERY } from '@/lib/jobs/common-crawl-index'
import { dayforceJobs, FEED_SYSTEMS, isJobSystemName, dayforceKnownName } from '@/lib/jobs/board-discovery-rules'

describe('Dayforce boards', () => {
  it('reads the board key from new and old Dayforce addresses', () => {
    expect(dayforceBoardKey('https://jobs.dayforcehcm.com/en-US/acv/CANDIDATEPORTAL/jobs/41836')).toBe('acv/candidateportal')
    expect(dayforceBoardKey('https://jobs.dayforcehcm.com/fr-CA/signanthealth/CANDIDATEPORTAL')).toBe('signanthealth/candidateportal')
    expect(dayforceBoardKey('https://us58.dayforcehcm.com/CandidatePortal/en-US/acme/Site/ACMECAREERS/Posting/View/12')).toBe('acme/acmecareers')
    expect(dayforceBoardKey('https://jobs.dayforcehcm.com/_next/static/x.js')).toBeNull()
    expect(dayforceBoardKey('https://us58.dayforcehcm.com/MyDayforce/Login')).toBeNull()
    expect(DISCOVERY.dayforce.prefixes).toContain('com,dayforcehcm,jobs)/')
    expect(FEED_SYSTEMS).toContain('dayforce')
    expect(isJobSystemName('Dayforce')).toBe(true)
  })

  it('keeps US and virtual jobs with their text, and drops jobs placed abroad', () => {
    const jobs = dayforceJobs('acv/candidateportal', {
      jobPostings: [
        { jobPostingId: 41836, jobTitle: 'Senior Data Analyst', jobDescription: '<p>Analyze &amp; report</p>', postingStartTimestampUTC: '2026-12-28T07:00:00+00:00',
          postingLocations: [{ formattedAddress: 'Buffalo, NY, USA', isoCountryCode: 'US', stateCode: 'NY', cityName: 'Buffalo' }] },
        { jobPostingId: 2, jobTitle: 'Product Manager', hasVirtualLocation: true, postingLocations: [] },
        { jobPostingId: 3, jobTitle: 'Account Manager', postingLocations: [{ formattedAddress: 'Toronto, ON, Canada', isoCountryCode: 'CA', stateCode: 'ON' }] },
      ],
    }, 'ACV Auctions')
    expect(jobs.map((j) => j.id)).toEqual(['41836', '2'])
    expect(jobs[0].url).toBe('https://jobs.dayforcehcm.com/en-US/acv/candidateportal/jobs/41836')
    expect(jobs[0].urls).toContain('https://jobs.dayforcehcm.com/en-US/acv/CANDIDATEPORTAL/jobs/41836')
    expect(jobs[0].posting).toMatchObject({ employer: 'ACV Auctions', state: 'NY', location: 'Buffalo, NY' })
    expect(jobs[0].posting.description).toContain('Analyze & report')
    expect(jobs[1].posting.location).toBe('Remote, United States')
  })
})

describe('dayforceKnownName (2026-12-30 check)', () => {
  it('names Dayforce\'s own board, whose page gives no client name', () => {
    expect(dayforceKnownName('mydayforce', null)).toBe('Dayforce')
    expect(dayforceKnownName('MyDayforce', 'Dayforce')).toBe('Dayforce')
  })
  it('keeps a filed employer and refuses a job system\'s name elsewhere', () => {
    expect(dayforceKnownName('kindeva', 'Kindeva Drug Delivery')).toBe('Kindeva Drug Delivery')
    expect(dayforceKnownName('acme', 'Dayforce')).toBeNull()
    expect(dayforceKnownName('acme', null)).toBeNull()
  })
})
