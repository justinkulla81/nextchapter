import { describe, expect, it } from 'vitest'
import {
  bambooDetail, bambooJobs, breezyJobs, DISCOVERY, paylocityJobs, recruiteeJobs, ripplingCompanyName, ripplingDetail, ripplingJobs, teamtailorJobs,
} from '@/lib/jobs/board-discovery-rules'
import { workableBlockedUntil, workableJobs, workableResume, workableViewId } from '@/lib/jobs/workable-feed-rules'
import { BOARD_REVIVE_PREDICATE_SQL, reviveKey } from '@/lib/jobs/board-revive-rules'
import { readFileSync } from 'node:fs'

describe('discovery keys for the systems added 2026-12-21', () => {
  it('names the board from its address', () => {
    expect(DISCOVERY.recruitee.key('https://samy1.recruitee.com/o/operations-director-us')).toBe('samy1')
    expect(DISCOVERY.recruitee.key('https://www.recruitee.com/pricing')).toBeNull()
    expect(DISCOVERY.bamboohr.key('https://cys.bamboohr.com/careers/62')).toBe('cys')
    expect(DISCOVERY.bamboohr.key('https://api.bamboohr.com/x')).toBeNull()
    expect(DISCOVERY.breezy.key('https://25madison-llc.breezy.hr/p/b3601a63cde6-director')).toBe('25madison-llc')
    expect(DISCOVERY.teamtailor.key('https://kpmgglobalservices.teamtailor.com/jobs')).toBe('kpmgglobalservices')
    expect(DISCOVERY.rippling.key('https://ats.rippling.com/15-lightyears-careers/jobs/1025384c')).toBe('15-lightyears-careers')
    expect(DISCOVERY.rippling.key('https://ats.rippling.com/en-GB/acme/jobs')).toBe('acme')
    expect(DISCOVERY.rippling.key('https://ats.rippling.com/ab-cd/jobs')).toBe('ab-cd')
    expect(DISCOVERY.rippling.key('https://ats.rippling.com/jobs')).toBeNull()
    expect(DISCOVERY.paylocity.key('https://recruiting.paylocity.com/recruiting/jobs/all/6b7b63e7-e5c2-4af8-823c-65814077e31d')).toBe('6b7b63e7-e5c2-4af8-823c-65814077e31d')
    expect(DISCOVERY.paylocity.key('https://recruiting.paylocity.com/Recruiting/Jobs/All/BF3AA729-51a1-4115-9406-df9edbecd04a/Emmanuel-Faith')).toBe('bf3aa729-51a1-4115-9406-df9edbecd04a')
    expect(DISCOVERY.paylocity.key('https://recruiting.paylocity.com/Recruiting/Jobs/Details/4722364')).toBeNull()
  })
})

describe('readers', () => {
  it('Recruitee keeps published US offers with their text', () => {
    const jobs = recruiteeJobs('samy1', { offers: [
      { id: 1, title: 'Operations Director US', company_name: 'SAMY', careers_url: 'https://samy1.recruitee.com/o/ops', country_code: 'US', city: 'Miami', state_code: 'FL',
        location: 'Miami, Florida, United States', description: '<p>Lead ops.</p>', requirements: '<ul><li>10 years</li></ul>', published_at: '2026-12-03 12:28:23 UTC', status: 'published',
        employment_type_code: 'fulltime_permanent', salary: { min: '90000', max: '120000', period: 'year', currency: 'USD' } },
      { id: 2, title: 'Branch Manager', company_name: 'SAMY', careers_url: 'https://samy1.recruitee.com/o/bm', country_code: 'FR', status: 'published' },
    ] })
    expect(jobs).toHaveLength(1)
    expect(jobs[0].posting).toMatchObject({ title: 'Operations Director US', employer: 'SAMY', state: 'FL', city: 'Miami', employmentType: 'full_time', salaryMin: 90000, salaryMax: 120000 })
    expect(jobs[0].posting.description).toContain('10 years')
    expect(jobs[0].posting.postedAt?.toISOString()).toBe('2026-12-03T12:28:23.000Z')
  })

  it('BambooHR keeps US jobs, needs the detail for the text', () => {
    const jobs = bambooJobs('cys', { result: [
      { id: '62', jobOpeningName: 'Clinical Therapist', employmentStatusLabel: 'Full-Time', location: { city: 'Centennial', state: 'Colorado' }, atsLocation: { country: null } },
      { id: '77', jobOpeningName: 'Support Facilitator', location: { city: 'Auckland', state: null }, atsLocation: { country: 'New Zealand' } },
    ] }, 'CYS')
    expect(jobs.map((j) => j.url)).toEqual(['https://cys.bamboohr.com/careers/62'])
    expect(jobs[0].needsDetail).toBe(true)
    expect(jobs[0].posting).toMatchObject({ state: 'CO', employer: 'CYS', employmentType: 'full_time' })
    expect(bambooDetail({ result: { jobOpening: { description: '<p>Help families.</p>', datePosted: '2026-11-02' } } })).toEqual({ text: 'Help families.', postedAt: new Date('2026-11-02') })
  })

  it('Breezy keeps jobs with a US place', () => {
    const jobs = breezyJobs([
      { id: 'b36', name: 'Director of Engineering', url: 'https://25madison-llc.breezy.hr/p/b36-director', published_date: '2026-07-08T18:14:42.276Z', type: { name: 'Full-Time' },
        location: { country: { id: 'US', name: 'United States' }, name: 'New York, NY', state: { id: 'NY' } }, company: { name: '25madison' } },
      { id: 'x', name: 'Engineer', url: 'https://a.breezy.hr/p/x', location: { country: { id: 'GB' }, name: 'London' } },
    ])
    expect(jobs).toHaveLength(1)
    expect(jobs[0].posting).toMatchObject({ employer: '25madison', state: 'NY', location: 'New York, NY', employmentType: 'full_time' })
  })

  it('Teamtailor reads the RSS feed and keeps US jobs', () => {
    const xml = `<rss version="2.0"><channel><title>Acme Careers</title>
      <item><title>Financial Analyst</title><description>&lt;p&gt;Model &amp;amp; forecast.&lt;/p&gt;</description><pubDate>Mon, 16 Nov 2026 15:09:51 +0100</pubDate>
      <link>https://acme.teamtailor.com/jobs/101-financial-analyst</link><tt:locations><tt:location><tt:city>Boston</tt:city><tt:country>United States</tt:country></tt:location></tt:locations></item>
      <item><title>Customer Success</title><description>x</description><link>https://acme.teamtailor.com/jobs/102-cs</link><tt:locations><tt:location><tt:city>Örebro</tt:city><tt:country>Sweden</tt:country></tt:location></tt:locations></item>
      </channel></rss>`
    const t = teamtailorJobs(xml)
    expect(t.employer).toBe('Acme')
    expect(t.jobs.map((j) => j.id)).toEqual(['101'])
    expect(t.jobs[0].posting).toMatchObject({ title: 'Financial Analyst', location: 'Boston, United States', city: 'Boston' })
    expect(t.jobs[0].posting.description).toBe('Model & forecast.')
  })

  it('Rippling keeps US jobs and reads the detail', () => {
    const jobs = ripplingJobs('acme', [
      { uuid: 'u1', name: 'Commercial Project Manager', url: 'https://ats.rippling.com/acme/jobs/u1', workLocation: { label: 'Lake Mary, FL' } },
      { uuid: 'u2', name: 'Engineer', workLocation: { label: 'Toronto, Canada' } },
    ], 'Acme')
    expect(jobs.map((j) => j.id)).toEqual(['u1'])
    expect(jobs[0].posting.state).toBe('FL')
    expect(ripplingDetail({ description: { role: '<p>Run projects.</p>', company: '<p>We build.</p>' }, createdOn: '2026-09-29T08:28:51-07:00', employmentType: { id: 'Salaried, full-time' } }))
      .toEqual({ text: 'Run projects.\n\nWe build.', postedAt: new Date('2026-09-29T15:28:51Z'), employmentType: 'full_time' })
  })

  // The list, as api.rippling.com/platform/api/ats/v1/board/<slug>/jobs returned it on 2026-12-28: one row per place, the same uuid.
  it('Rippling lists a job open in several places once, and names the employer from the job record', () => {
    const jobs = ripplingJobs('solidus-resources', [
      { uuid: '7ce1', name: 'Chief Chemist', url: 'https://ats.rippling.com/solidus-resources/jobs/7ce1', workLocation: { label: 'Imlay, NV' } },
      { uuid: '7ce1', name: 'Chief Chemist', url: 'https://ats.rippling.com/solidus-resources/jobs/7ce1', workLocation: { label: 'Winnemucca, NV' } },
      { uuid: 'a16f', name: 'Analyst', workLocation: { label: 'London, United Kingdom' } },
      { uuid: 'a16f', name: 'Analyst', workLocation: { label: 'Remote (United States)' } },
    ], 'Solidus Resources, LLC')
    expect(jobs.map((j) => [j.id, j.posting.location])).toEqual([['7ce1', 'Imlay, NV'], ['a16f', 'Remote (United States)']])
    expect(ripplingCompanyName({ companyName: ' Solidus Resources, LLC ' })).toBe('Solidus Resources, LLC')
    expect(ripplingCompanyName({})).toBeNull()
    expect(ripplingCompanyName(null)).toBeNull()
  })

  // Shapes from live boards, 2026-12-28: State empty, the place in LocationName, Metro or the title; CRLF line ends.
  it('Paylocity reads the state from LocationName, Metro or the title when JobLocation.State is empty', () => {
    const jobs = [
      { JobId: 1, JobTitle: 'Associate Director, Quality', LocationName: 'Branchburg, NJ', IsInternal: false, IsRemote: false, JobLocation: { Name: 'Branchburg, NJ', City: null, State: null, Country: 'USA' } },
      { JobId: 2, JobTitle: 'Per Diem LPN', LocationName: 'Boston, MA', IsRemote: false, JobLocation: { Metro: 'Boston, MA', City: null, State: null, Country: 'USA' } },
      { JobId: 3, JobTitle: 'Partner Success Director - Massachusetts', LocationName: 'Massachussets', IsRemote: false, JobLocation: { Name: 'Massachussets', Metro: 'Boston', State: null, Country: 'USA' } },
      { JobId: 4, JobTitle: 'Controller-Remote (Pacific time)', LocationName: '', IsRemote: true, JobLocation: { State: null, Country: 'USA' } },
      { JobId: 5, JobTitle: 'Call Center Representative', LocationName: 'Rhinelander', IsRemote: false, JobLocation: { City: 'Rhinelander', State: null, Country: 'USA' } },
      { JobId: 6, JobTitle: 'Engineer', LocationName: 'Hyderabad', IsRemote: false, JobLocation: { State: 'Telangana', Country: 'India' } },
    ]
    const html = `<html>\r\n<head><title>Century Therapeutics, Inc. - Job Opportunities</title></head><script>\r\n    window.pageData = ${JSON.stringify({ Jobs: jobs })};\r\n</script></html>`
    const p = paylocityJobs(html)
    expect(p.employer).toBe('Century Therapeutics, Inc.')
    expect(p.total).toBe(6)
    expect(p.jobs.map((j) => [j.id, j.posting.state, j.posting.location])).toEqual([
      ['1', 'NJ', 'Branchburg, NJ'],
      ['2', 'MA', 'Boston, MA'],
      ['3', 'MA', 'MA'],
      ['4', null, 'Remote, United States'],
      ['5', null, 'United States'],
    ])
  })

  // Shapes from live boards, 2026-12-31: Country "USA" and no state, the place a work style, a list or blank.
  it('Paylocity keeps a job whose country is the US when its place names no state', () => {
    const jobs = [
      { JobId: 1, JobTitle: 'Physician Senior Recruiter', LocationName: 'Remote Worker - N/A', IsRemote: false, JobLocation: { City: null, State: null, Country: 'USA' } },
      { JobId: 2, JobTitle: 'Project Associate I', LocationName: 'Various Locations', IsRemote: false, JobLocation: { Name: 'Various Locations', State: null, Country: 'USA' } },
      { JobId: 3, JobTitle: 'Corporate Controller', LocationName: '', IsRemote: false, JobLocation: { State: null, Country: 'USA' } },
      { JobId: 4, JobTitle: 'Structural Engineer', LocationName: 'Indianapolis, Raleigh', IsRemote: false, JobLocation: { State: null, Country: 'USA' } },
      { JobId: 5, JobTitle: 'Engineer', LocationName: '', IsRemote: false, JobLocation: { State: null, Country: null } },
      { JobId: 6, JobTitle: 'Engineer', LocationName: 'Toronto', IsRemote: false, JobLocation: { State: null, Country: 'Canada' } },
    ]
    const html = `<html><head><title>LucidHealth - Job Opportunities</title></head><script>\n window.pageData = ${JSON.stringify({ Jobs: jobs })};\n</script></html>`
    expect(paylocityJobs(html).jobs.map((j) => [j.id, j.posting.state, j.posting.location])).toEqual([
      ['1', null, 'Remote, United States'],
      ['2', null, 'United States'],
      ['3', null, 'United States'],
      ['4', null, 'United States'],
    ])
  })

  it('Paylocity reads pageData and the company name from the title', () => {
    const html = `<html><head><title>Emmanuel Faith Community Church - Job Opportunities</title></head><script>
      window.pageData = {"Jobs":[{"JobId":4722364,"JobTitle":"Finance Manager","PublishedDate":"2026-12-16T17:50:00-06:00","IsInternal":false,"IsRemote":false,"JobLocation":{"City":"Escondido","State":"CA","Country":"USA"}},{"JobId":5,"JobTitle":"Internal Role","IsInternal":true,"JobLocation":{"State":"CA"}}]};
      </script></html>`
    const p = paylocityJobs(html)
    expect(p.employer).toBe('Emmanuel Faith Community Church')
    expect(p.jobs.map((j) => j.url)).toEqual(['https://recruiting.paylocity.com/Recruiting/Jobs/Details/4722364'])
    expect(p.jobs[0].posting).toMatchObject({ state: 'CA', location: 'Escondido, CA' })
  })
})

describe('Workable feed rules', () => {
  it('keeps published US jobs with text and an employer', () => {
    const jobs = workableJobs({ jobs: [
      { id: 'a', title: 'Director of Development', url: 'https://jobs.workable.com/view/ixXChokTfsEpbo7tNRrhg6/remote-director', state: 'published', description: '<p>Raise funds.</p>',
        employmentType: 'Full-time', created: '2026-12-18T18:40:13.704Z', workplace: 'remote', location: { city: 'Washington', subregion: 'District of Columbia', countryName: 'United States' },
        company: { title: 'Foster America' } },
      { id: 'b', title: 'Engineer', url: 'https://jobs.workable.com/view/zz/x', location: { countryName: 'Greece' }, company: { title: 'X' } },
      { id: 'c', title: 'Analyst', url: 'https://jobs.workable.com/view/yy/x', location: { countryName: 'United States' } },
    ] })
    expect(jobs).toHaveLength(1)
    expect(jobs[0].posting).toMatchObject({ employer: 'Foster America', state: 'DC', location: 'Washington, District of Columbia, United States', employmentType: 'full_time' })
    expect(workableViewId(jobs[0].url)).toBe('ixXChokTfsEpbo7tNRrhg6')
  })

  it('resumes from the last answer and waits out a block', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(workableResume('{"nextPageToken":"eyJzZWFy+/=","blockedUntil":null,"pages":75')).toEqual({ pageToken: 'eyJzZWFy+/=', blockedUntil: null })
    expect(workableResume('{"nextPageToken":null,"blockedUntil":"2026-12-22T11:45:00.000Z"').blockedUntil?.toISOString()).toBe('2026-12-22T11:45:00.000Z')
    expect(workableResume(null)).toEqual({ pageToken: null, blockedUntil: null })
    expect(workableBlockedUntil('85532', now).getTime() - now.getTime()).toBe(85_532_000)
    expect(workableBlockedUntil(null, now).getTime() - now.getTime()).toBe(3_600_000)
    expect(workableBlockedUntil('999999', now).getTime() - now.getTime()).toBe(2 * 86_400_000)
  })
})

describe('board revive', () => {
  it('repeats the partial index predicate word for word', () => {
    const sql = readFileSync('prisma/manual/2026-12-21-board-revive-index.sql', 'utf8').replace(/\s+/g, ' ')
    expect(sql).toContain(`WHERE ${BOARD_REVIVE_PREDICATE_SQL.replace(/\s+/g, ' ')};`)
  })

  it('keys a job by employer and title', () => {
    expect(reviveKey('Acme, Inc.', 'Senior  Accountant')).toBe(reviveKey('acme inc', 'senior accountant'))
  })
})

describe('Workday one-job check (app checker and GitHub relay)', () => {
  const full = {
    total: 585,
    jobPostings: [{ externalPath: '/job/Columbus-OH/Nurse_R123' }, { externalPath: '/job/x' }],
    facets: [
      { facetParameter: 'locationMainGroup', values: [
        { descriptor: 'Locations', values: [{ descriptor: 'United States of America', count: 570 }, { descriptor: 'Canada', count: 15 }] },
      ] },
      { facetParameter: 'timeType', values: [{ descriptor: 'Full time', count: 400 }] },
    ],
  }

  it('reads total, US jobs and the first job', async () => {
    const { readWorkdayCheck } = await import('@/lib/jobs/board-discovery-rules')
    expect(readWorkdayCheck(200, null, full)).toEqual({ ok: true, rateLimited: false, jobs: 585, us: 570, firstPath: '/job/Columbus-OH/Nurse_R123' })
  })

  it('tells a bot challenge, a rate limit and a gone site apart', async () => {
    const { readWorkdayCheck } = await import('@/lib/jobs/board-discovery-rules')
    expect(readWorkdayCheck(429, 'challenge', null).blocked).toBe(true)
    expect(readWorkdayCheck(429, null, null)).toMatchObject({ ok: false, rateLimited: true })
    expect(readWorkdayCheck(422, null, { errorCode: 'HTTP_422' })).toMatchObject({ ok: false, rateLimited: false })
    expect(readWorkdayCheck(422, null, null).blocked).toBeUndefined()
    expect(readWorkdayCheck(200, null, { total: 0, jobPostings: [], facets: [] })).toMatchObject({ ok: true, jobs: 0, us: null })
  })

  it('the relay trims a body without changing what the app reads', async () => {
    const { readWorkdayCheck } = await import('@/lib/jobs/board-discovery-rules')
    const { trimBody } = await import('../../scripts/workday-relay/run.mjs')
    const trimmed = trimBody(full)
    expect(trimmed).toEqual({ total: 585, jobPostings: [{ externalPath: '/job/Columbus-OH/Nurse_R123' }], facets: [{ values: [{ descriptor: 'United States of America', count: 570 }] }] })
    expect(readWorkdayCheck(200, null, trimmed)).toEqual(readWorkdayCheck(200, null, full))
    expect(trimBody(null)).toBeNull()
  })
})

describe('discovered-board feed lanes', () => {
  it('keeps paced boards on worker 0, which then helps with the rest', async () => {
    const { boardLanes } = await import('@/lib/jobs/board-discovery-rules')
    const boards = [
      { id: 'p1', system: 'paylocity' }, { id: 'g1', system: 'greenhouse' }, { id: 'p2', system: 'paylocity' },
      { id: 'r1', system: 'rippling' }, { id: 'b1', system: 'bamboohr' },
    ]
    const take = boardLanes(boards, ['paylocity'])
    expect(take(3)?.id).toBe('g1')
    expect(take(0)?.id).toBe('p1')
    expect(take(5)?.id).toBe('r1')
    expect(take(0)?.id).toBe('p2')
    expect(take(0)?.id).toBe('b1')
    expect(take(1)).toBeUndefined()
    expect(take(0)).toBeUndefined()
  })

  it('never hands a paced board to another worker', async () => {
    const { boardLanes } = await import('@/lib/jobs/board-discovery-rules')
    const take = boardLanes([{ id: 'p1', system: 'paylocity' }], ['paylocity'])
    expect(take(1)).toBeUndefined()
    expect(take(0)?.id).toBe('p1')
  })

  it('gives each paced system its own worker', async () => {
    const { boardLanes } = await import('@/lib/jobs/board-discovery-rules')
    const take = boardLanes([{ id: 'p1', system: 'paylocity' }, { id: 'r1', system: 'rippling' }, { id: 'g1', system: 'greenhouse' }], ['paylocity', 'rippling'])
    expect(take(1)?.id).toBe('r1')
    expect(take(2)?.id).toBe('g1')
    expect(take(0)?.id).toBe('p1')
    expect(take(1)).toBeUndefined()
  })
})

describe('Greenhouse remote jobs named US only by their office', () => {
  it('keeps a remote job with a US office, not a job placed abroad or with no US office', async () => {
    const { greenhouseJobs } = await import('@/lib/jobs/board-discovery-rules')
    const jobs = greenhouseJobs('storyblok', {
      jobs: [
        { id: 1, title: 'Account Executive - North Eastern USA', location: { name: 'Remote' }, offices: [{ name: 'Remote' }, { name: 'United States of America' }] },
        { id: 2, title: 'Account Executive', location: { name: '' }, offices: [{ name: 'New York Office', location: 'New York, NY, United States' }] },
        { id: 3, title: 'Design Lead', location: { name: 'Remote' }, offices: [{ name: 'Remote' }] },
        { id: 4, title: 'Engineer', location: { name: 'Vienna, Austria' }, offices: [{ name: 'United States of America' }] },
        { id: 5, title: 'Analyst', location: { name: 'Denver, CO' } },
      ],
    }, 'Storyblok')
    expect(jobs.map((j) => [j.id, j.posting.location, j.posting.state])).toEqual([
      ['1', 'Remote, United States', null], ['2', 'New York, NY, United States', 'NY'], ['5', 'Denver, CO', 'CO'],
    ])
  })
})

describe('board names from our own rows (Ashby and Lever pages that give none)', () => {
  it('looks under the lowercased key and the board as its job links spell it', async () => {
    const { ashbyBoardPrefixes } = await import('@/lib/jobs/board-discovery-rules')
    expect(ashbyBoardPrefixes('posthog', [{ jobUrl: 'https://jobs.ashbyhq.com/PostHog/a1639467-d34d' }, { jobUrl: 'https://jobs.ashbyhq.com/PostHog/b2' }]))
      .toEqual(['https://jobs.ashbyhq.com/posthog/', 'https://jobs.ashbyhq.com/PostHog/'])
    expect(ashbyBoardPrefixes('saronic', [{ jobUrl: 'https://jobs.ashbyhq.com/saronic/x' }])).toEqual(['https://jobs.ashbyhq.com/saronic/'])
    expect(ashbyBoardPrefixes('mesh', [])).toEqual(['https://jobs.ashbyhq.com/mesh/'])
  })

  it('takes the most common name', async () => {
    const { mostCommonName } = await import('@/lib/jobs/board-discovery-rules')
    expect(mostCommonName(['Saronic', 'Saronic Technologies', 'Saronic', null, ' '])).toBe('Saronic')
    expect(mostCommonName([null, ''])).toBeNull()
  })
})

describe('US country spellings', () => {
  it('reads every spelling a job system uses for the US, and no other country', async () => {
    const { isUsJob } = await import('@/lib/jobs/board-discovery-rules')
    for (const c of ['US', 'usa', 'United States', 'United States of America', 'U.S.', 'U.S.A.']) expect(isUsJob(null, c)).toBe(true)
    for (const c of ['Canada', 'United Kingdom', 'UAE', 'Australia', 'United States Minor Outlying Islands']) expect(isUsJob(null, c)).toBe(false)
  })
})

describe('board reads that got no answer', () => {
  it('counts a timeout or a server error as passing, and a 404, 410 or 400 as firm', async () => {
    const { isPassingFailure } = await import('@/lib/jobs/board-discovery-rules')
    for (const s of [0, 401, 403, 408, 500, 502, 503, 504]) expect(isPassingFailure(s)).toBe(true)
    for (const s of [200, 400, 404, 410]) expect(isPassingFailure(s)).toBe(false)
  })
})

describe('Teamtailor city that is the country', () => {
  it('does not repeat the country', async () => {
    const { teamtailorJobs } = await import('@/lib/jobs/board-discovery-rules')
    const xml = `<rss><channel><title>Tilt Collective</title><item><title>Associate, Grants</title><link>https://tiltcollective.teamtailor.com/jobs/8942968-associate-grants</link><remoteStatus>fully</remoteStatus><tt:locations><tt:location><tt:city>United States</tt:city><tt:country>United States</tt:country></tt:location></tt:locations></item></channel></rss>`
    expect(teamtailorJobs(xml).jobs.map((j) => j.posting.location)).toEqual(['Remote, United States'])
  })
})
