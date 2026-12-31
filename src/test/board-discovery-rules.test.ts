import { describe, expect, it } from 'vitest'
import {
  ashbyJobs, bambooCompanyName, isJobSystemName, newRowsAllowed, blocksForPrefix, DISCOVERY, greenhouseJobs, isUsJob, keysInBlock, leverJobs, nameFromTitle, nextReadDelayMs, parseClusterLine,
  smartRecruitersJobs, smartRecruitersText, stateIn, type IndexBlock,
} from '@/lib/jobs/board-discovery-rules'

const blk = (key: string, offset: number): IndexBlock => ({ key, file: 'cdx-00100.gz', offset, length: 100 })

describe('Common Crawl index', () => {
  it('reads a cluster.idx line', () => {
    expect(parseClusterLine('io,greenhouse,job-boards)/acme 20261210114538\tcdx-00217.gz\t260521\t256496\t2')).toEqual(
      { key: 'io,greenhouse,job-boards)/acme', file: 'cdx-00217.gz', offset: 260521, length: 256496 },
    )
  })

  it('takes the block before the prefix and every block inside it', () => {
    const lines = [blk('io,goo)/', 1), blk('io,greenhouse,a)/', 2), blk('io,greenhouse,job-boards)/abc', 3), blk('io,greenhouse,job-boards)/zz', 4), blk('io,grid)/', 5)]
    const r = blocksForPrefix(lines, 'io,greenhouse,job-boards)/')
    expect(r.blocks.map((b) => b.offset)).toEqual([2, 3, 4])
    expect(r.done).toBe(true)
  })

  it('names boards from captured urls', () => {
    const text = [
      'io,greenhouse,job-boards)/acme/jobs/123 20261201 {"url": "https://job-boards.greenhouse.io/acme/jobs/123", "status": "200"}',
      'io,greenhouse,job-boards)/embed/job_board?for=beta 20261201 {"url": "https://job-boards.greenhouse.io/embed/job_board?for=beta", "status": "200"}',
      'io,greenhouse,job-boards)/gone 20261201 {"url": "https://job-boards.greenhouse.io/gone", "status": "404"}',
    ].join('\n')
    expect(keysInBlock(text, 'greenhouse', 'io,greenhouse,job-boards)/')).toEqual(['acme', 'beta', 'gone'])
    expect(DISCOVERY.workday.key('https://capitalone.wd12.myworkdayjobs.com/en-US/Capital_One/job/McLean-VA/x')).toBe('capitalone|wd12|Capital_One')
    expect(DISCOVERY.ashby.key('https://jobs.ashbyhq.com/Notion%20Labs/abc')).toBe('notion labs')
    expect(DISCOVERY.smartrecruiters.key('https://jobs.smartrecruiters.com/AbbVie/3743990017551276-msl')).toBe('abbvie')
  })
})

describe('board readers', () => {
  it('keeps only US Greenhouse jobs and lists every address the job can be held under', () => {
    const jobs = greenhouseJobs('acme', {
      jobs: [
        { id: 7, title: 'Senior Accountant', absolute_url: 'https://acme.com/careers?gh_jid=7', location: { name: 'Austin, TX' }, content: '&lt;p&gt;Close the books.&lt;/p&gt;', company_name: 'Acme' },
        { id: 8, title: 'Accountant', location: { name: 'London, United Kingdom' }, company_name: 'Acme' },
      ],
    }, 'Acme')
    expect(jobs).toHaveLength(1)
    expect(jobs[0].url).toBe('https://job-boards.greenhouse.io/acme/jobs/7')
    expect(jobs[0].urls).toContain('https://acme.com/careers?gh_jid=7')
    expect(jobs[0].posting.state).toBe('TX')
    expect(jobs[0].posting.description).toContain('Close the books')
  })

  it('reads Lever country, commitment and yearly pay', () => {
    const jobs = leverJobs('acme', [
      { id: 'a1', text: 'Product Manager', country: 'US', categories: { location: 'New York, NY', commitment: 'Full-time' }, descriptionPlain: 'Own the roadmap.', salaryRange: { min: 150000, max: 180000, currency: 'USD', interval: 'per-year-salary' } },
      { id: 'a2', text: 'Product Manager', country: 'SG', categories: { location: 'Singapore' } },
    ], 'Acme')
    expect(jobs.map((j) => j.id)).toEqual(['a1'])
    expect(jobs[0].posting.employmentType).toBe('full_time')
    expect(jobs[0].posting.salaryMin).toBe(150000)
  })

  it('reads Ashby addresses', () => {
    const jobs = ashbyJobs('notion', { jobs: [{ id: 'x', title: 'Head of Security', employmentType: 'FullTime', location: 'San Francisco', address: { postalAddress: { addressCountry: 'United States', addressRegion: 'California', addressLocality: 'San Francisco' } } }] }, 'Notion')
    expect(jobs[0].posting.state).toBe('CA')
    expect(jobs[0].posting.city).toBe('San Francisco')
  })

  it('reads SmartRecruiters lists and job text', () => {
    const jobs = smartRecruitersJobs({ content: [{ id: '374', name: 'Medical Science Liaison', company: { identifier: 'AbbVie', name: 'AbbVie' }, location: { city: 'Philadelphia', region: 'PA', country: 'us' }, typeOfEmployment: { label: 'Full-time' } }] })
    expect(jobs[0].url).toBe('https://jobs.smartrecruiters.com/AbbVie/374')
    expect(jobs[0].urls).toContain('https://jobs.smartrecruiters.com/abbvie/374')
    expect(jobs[0].needsDetail).toBe(true)
    expect(smartRecruitersText({ jobAd: { sections: { jobDescription: { title: 'Job Description', text: '<p>Educate physicians.</p>' } } } })).toContain('Educate physicians')
  })

  it('finds states, names and read delays', () => {
    expect(stateIn('Philadelphia, Pennsylvania, United States')).toBe('PA')
    expect(stateIn('Remote')).toBeNull()
    expect(nameFromTitle('<title>Notion Jobs</title>')).toBe('Notion')
    expect(nameFromTitle('<title>\n\t\tBambooHR\t</title>')).toBeNull()
    expect(isJobSystemName('BambooHR')).toBe(true)
    expect(isJobSystemName('Bamboo Health')).toBe(false)
    expect(bambooCompanyName({ result: { name: 'AmeriPharma ' } })).toBe('AmeriPharma')
    expect(bambooCompanyName({ result: { name: 'Our Company' } })).toBeNull()
    expect(bambooCompanyName(null)).toBeNull()
    expect(nameFromTitle('<title>Palantir Technologies</title>')).toBe('Palantir Technologies')
    expect(nextReadDelayMs(12, true)).toBe(2 * 86_400_000)
    expect(nextReadDelayMs(0, true)).toBe(7 * 86_400_000)
  })
})

describe('newRowsAllowed', () => {
  it('stops new rows at the board cap', () => {
    expect(newRowsAllowed(522_000, 600_000)).toBe(5000)
    expect(newRowsAllowed(599_500, 600_000)).toBe(500)
    expect(newRowsAllowed(610_000, 600_000)).toBe(0)
    expect(newRowsAllowed(null, 600_000)).toBe(0)
  })
})

describe('Greenhouse work style in the place field (Cloudflare, 2026-12-30)', () => {
  const job = (id: number, location: string, offices: string[]) => ({ id, title: 'Account Executive', location: { name: location }, offices: offices.map((name) => ({ name })), company_name: 'Cloudflare' })
  it('takes the US office for "Hybrid" and "In-Office" jobs and skips one with only offices abroad', () => {
    const jobs = greenhouseJobs('cloudflare', { jobs: [
      job(1, 'Hybrid', ['Austin, TX']),
      job(2, 'Hybrid; In-Office', ['London, United Kingdom', 'San Francisco, CA']),
      job(3, 'Distributed', ['United States']),
      job(4, 'Hybrid', ['Singapore']),
    ] }, 'Cloudflare')
    expect(jobs.map((j) => [j.id, j.posting.location])).toEqual([['1', 'Austin, TX'], ['2', 'San Francisco, CA'], ['3', 'Remote, United States']])
  })
  it('still skips a job placed in a city abroad', () => {
    expect(greenhouseJobs('cloudflare', { jobs: [job(5, 'Lisbon, Portugal', ['Austin, TX'])] }, 'Cloudflare')).toEqual([])
  })
})

describe('a place that ends with a state code and ZIP (2026-12-30)', () => {
  it('is a US place with that state', () => {
    for (const p of ['6990 Jurupa Ave, Riverside, CA 92504', '6990 Jurupa Ave   Riverside CA 92504', 'Riverside, CA 92504-1234']) {
      expect(isUsJob(p)).toBe(true)
      expect(stateIn(p)).toBe('CA')
    }
  })
  it('is not fooled by a code that is not a state or a postcode abroad', () => {
    expect(isUsJob('Toronto, ON M5V 2T6')).toBe(false)
    expect(isUsJob('London, UK 12345')).toBe(false)
  })
})

describe('a failed board read (Recruitee, 2026-12-30)', () => {
  it('is retried, not filed dead, on a refusal or a first "not found" for a board that had US jobs', async () => {
    const { failedReadVerdict, isPassingFailure } = await import('@/lib/jobs/board-discovery-rules')
    expect(isPassingFailure(403)).toBe(true)
    expect(failedReadVerdict(isPassingFailure(403), 0, 0)).toBe('retry')
    expect(failedReadVerdict(isPassingFailure(404), 181, 0)).toBe('retry')
    expect(failedReadVerdict(isPassingFailure(404), 181, 1)).toBe('dead')
    expect(failedReadVerdict(isPassingFailure(404), 0, 0)).toBe('dead')
    expect(failedReadVerdict(isPassingFailure(404), null, 0)).toBe('dead')
  })
})
