import { describe, expect, it } from 'vitest'
import { feedPlace } from '@/lib/jobs/feed-place'
import { boardRow } from '@/lib/jobs/gov-feed-core'
import { buildOpeningRow } from '@/lib/companies/job-openings'

describe('feedPlace', () => {
  it('reads the town and state the government feeds write', () => {
    expect(feedPlace('Louisville, KY')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(feedPlace('Seattle, WA, WA, United States')).toEqual({ city: 'Seattle', state: 'WA' })
    expect(feedPlace('Augusta, Maine')).toEqual({ city: 'Augusta', state: 'ME' })
    expect(feedPlace('AUSTIN, TX')).toEqual({ city: 'Austin', state: 'TX' })
    expect(feedPlace('Washington, District of Columbia')).toEqual({ city: 'Washington', state: 'DC' })
    expect(feedPlace('Fort Knox, Kentucky')).toEqual({ city: 'Fort Knox', state: 'KY' })
    expect(feedPlace('Elizabethtown, KY 42701')).toEqual({ city: 'Elizabethtown', state: 'KY' })
  })
  it('takes no town from a county, a campus, a statewide or negotiable location, or an unknown place', () => {
    for (const l of ['Richland County, SC, SC, United States', 'Columbus Campus', 'Location Negotiable After Selection', 'Statewide, CO, CO, United States',
      'Island of Oahu, HI, United States', 'Thurston County – Olympia, WA, WA, United States', 'Kentucky', 'Nowhereville, KY', '', null]) {
      expect(feedPlace(l), String(l)).toBeNull()
    }
  })
  it('is stored on a government feed row', () => {
    const now = new Date()
    const row = boardRow({ url: 'u', level: 'MID_IC', location: 'Louisville, KY', posting: { title: 'Analyst', employer: 'Louisville Metro Government', location: 'Louisville, KY', state: 'KY', description: '', postedAt: null, employmentType: null, salaryMin: null, salaryMax: null } }, { addedBy: 'neogov_feed', sourceName: 'NEOGOV' }, now, now)
    expect(row).toMatchObject({ locationCity: 'Louisville', locationState: 'KY' })
  })
})

describe('a posting date still to come', () => {
  const now = new Date('2027-01-02T06:00:00Z')
  const rowPosted = (postedAt: Date | null) =>
    boardRow({ url: 'u', level: 'MID_IC', location: 'Burlington, MA', posting: { title: 'Senior Product Manager', employer: 'PerkinElmer', location: 'Burlington, MA', state: 'MA', description: '', postedAt, employmentType: null, salaryMin: null, salaryMax: null } }, { addedBy: 'employer_sitemap_feed', sourceName: 'Employer career site' }, now, now).postedAt
  it('becomes the day the feed first saw the job, so the job does not sit on top of the board', () => {
    expect(rowPosted(new Date('2027-02-28T00:00:00Z'))).toEqual(now)
  })
  it('leaves a past date, and no date, as they are', () => {
    expect(rowPosted(new Date('2026-12-20T00:00:00Z'))).toEqual(new Date('2026-12-20T00:00:00Z'))
    expect(rowPosted(null)).toBeNull()
  })
  it('is not kept on the company opening either', () => {
    const opening = (postedAt: Date) => buildOpeningRow({ companyName: 'PerkinElmer', title: 'Senior Product Manager', url: 'https://x.example/1', postedAt }, 'c', 'board', { firstSeenAt: now, lastSeenAt: now, closedAt: null })?.postedAt
    expect(opening(new Date(Date.now() + 40 * 86_400_000))).toBeNull()
    expect(opening(new Date('2026-06-01T00:00:00Z'))).toBe('2026-06-01T00:00:00.000Z')
  })
})
