import { describe, expect, it } from 'vitest'
import { amazonPath, amazonPosting, bambooLocation, breezyDescription, breezyLocations, jibeLocation, jibePosting, jibeUrl, phenomKey, phenomUrl } from '@/lib/jobs/regional-ats-core'
import {
  inRegion,
  REGIONAL_AMAZON_BOARDS,
  REGIONAL_BAMBOOHR_BOARDS,
  REGIONAL_BREEZY_BOARDS,
  REGIONAL_JIBE_BOARDS,
  REGIONAL_ORACLE_BOARDS,
  REGIONAL_PHENOM_BOARDS,
  REGIONAL_WORKDAY_BOARDS,
} from '@/lib/jobs/regional-employer-boards'

describe('Jibe', () => {
  const norton = { host: 'www.nortonhealthcarecareers.com', employer: 'Norton Healthcare', place: 'Louisville, KY' }
  it('writes the job address the career site links to (the crawler stores the same one)', () => {
    expect(jibeUrl(norton, '165377')).toBe('https://www.nortonhealthcarecareers.com/jobs/165377?lang=en-us')
    expect(jibeUrl(norton, '')).toBe('https://www.nortonhealthcarecareers.com/jobs/')
  })
  it('takes the first of several locations, and the job text from all three parts', () => {
    const j = { slug: '1', title: 'Data Analyst', full_location: 'Louisville, Kentucky; Jeffersonville, Indiana', description: '<p>About</p>', responsibilities: '<p>Do</p>', qualifications: '<p>Need</p>', posted_date: '2026-12-01T00:00:00+0000', employment_type: 'FULL_TIME' }
    expect(jibeLocation(j)).toBe('Louisville, Kentucky')
    expect(inRegion(jibeLocation(j))).toBe(true)
    const p = jibePosting(norton, j)
    expect(p.description).toContain('About')
    expect(p.description).toContain('Need')
    expect(p.employmentType).toBe('full_time')
    expect(p.postedAt?.toISOString().slice(0, 10)).toBe('2026-12-01')
  })
})

describe('Phenom', () => {
  const ups = REGIONAL_PHENOM_BOARDS.find((b) => b.employer === 'UPS')!
  const lowes = REGIONAL_PHENOM_BOARDS.find((b) => b.employer === "Lowe's")!
  it('writes job addresses as each site links them', () => {
    const key = phenomKey(ups, { jobId: 'x', jobSeqNo: 'UPBUPSGLOBALR26027351EXTERNALENUS', title: 'Lead Program Manager, AI Governance & Enablement (Flex)' })
    expect(phenomUrl(ups, key!)).toBe('https://www.jobs-ups.com/us/en/job/UPBUPSGLOBALR26027351EXTERNALENUS/Lead-Program-Manager-AI-Governance-Enablement-Flex')
    expect(phenomUrl(lowes, phenomKey(lowes, { jobId: 'JR-02656283', title: 'Store Manager' })!)).toBe('https://talent.lowes.com/us/en/job/JR-02656283')
  })
})

describe('Amazon', () => {
  it('keeps the site path (id and title) and the qualifications in the text', () => {
    expect(amazonPath({ id_icims: '10404471', job_path: '/en/jobs/10404471/sr-operations-manager' })).toBe('10404471/sr-operations-manager')
    expect(amazonPath({ id_icims: '10404471' })).toBe('10404471')
    const p = amazonPosting(REGIONAL_AMAZON_BOARDS[0], { id_icims: '1', title: 'Area Manager', location: 'US, KY, Louisville', description: 'Lead a team', basic_qualifications: '- 2+ years', posted_date: 'December 10, 2026' })
    expect(p.location).toBe('US, KY, Louisville')
    expect(inRegion(p.location)).toBe(true)
    expect(p.description).toContain('Basic qualifications')
  })
  it('leaves out a Louisville in another state', () => {
    expect(inRegion('US, TN, Louisville')).toBe(false)
    expect(inRegion('US, OH, Jeffersonville')).toBe(false)
  })
})

describe('Breezy and BambooHR', () => {
  it('reads every location a Breezy job names', () => {
    expect(breezyLocations({ id: '1', friendly_id: '1-a', name: 'A', url: '', location: { city: 'Louisville', state: { id: 'KY', name: 'Kentucky' } } })).toEqual(['Louisville, KY'])
  })
  it('takes the job text up to the apply box', () => {
    expect(breezyDescription('<style>.description a{}</style><div class="description"><p>Hi</p></div><div class="apply-container">Apply</div>')).toBe('<div class="description"><p>Hi</p></div>')
    expect(breezyDescription('<p>none</p>')).toBe('')
  })
  it('writes a BambooHR place the region test reads', () => {
    expect(inRegion(bambooLocation({ id: '1', jobOpeningName: 'A', location: { city: 'Jeffersonville', state: 'Indiana' } }))).toBe(true)
  })
})

describe('regional boards, second round', () => {
  it('lists each board once', () => {
    const keys = [
      ...REGIONAL_WORKDAY_BOARDS.map((b) => `${b.host}/${b.site}`),
      ...REGIONAL_ORACLE_BOARDS.map((b) => `${b.host}/${b.site}`),
      ...REGIONAL_JIBE_BOARDS.map((b) => b.host),
      ...REGIONAL_PHENOM_BOARDS.map((b) => b.host),
      ...REGIONAL_BREEZY_BOARDS.map((b) => `breezy/${b.slug}`),
      ...REGIONAL_BAMBOOHR_BOARDS.map((b) => `bamboo/${b.slug}`),
    ]
    expect(new Set(keys).size).toBe(keys.length)
  })
  it("reads a national Oracle board only around the region", () => {
    const kroger = REGIONAL_ORACLE_BOARDS.find((b) => b.employer === 'Kroger')!
    expect(kroger.near?.miles).toBeLessThanOrEqual(50)
  })
})
