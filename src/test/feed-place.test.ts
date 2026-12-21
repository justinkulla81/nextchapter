import { describe, expect, it } from 'vitest'
import { feedPlace } from '@/lib/jobs/feed-place'
import { boardRow } from '@/lib/jobs/gov-feed-core'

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
