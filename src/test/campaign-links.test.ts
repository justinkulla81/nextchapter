import { describe, expect, it } from 'vitest'
import { campaignUrl, eventPath, isFamily, isLanding, landingLabel, landingTarget, parseEvent } from '@/lib/campaigns/campaign-links'
import { comparePath } from '@/lib/places/compare-cities'
import { readCampaignLinks } from '@/lib/workforce/edo-reports'
import { qrMatrix } from '@/lib/qr/qr-svg'

const home = { city: 'Louisville', state: 'KY', slug: 'louisville-ky', cbsa: '31140' }
const base = { slug: 'one-lou', key: 'dallas-linkedin', home, market: '19100', marketSlug: 'dallas-tx', custom: null, comparePath }

describe('landingTarget', () => {
  it('lands each choice where it should', () => {
    expect(landingTarget({ ...base, lands: 'jobs' })).toEqual({ target: '/jobs/region/louisville-ky' })
    const nashville = { city: 'Nashville', state: 'TN', slug: 'nashville-tn', cbsa: '34980' }
    expect(landingTarget({ ...base, home: nashville, lands: 'jobs' })).toEqual({ target: '/jobs?loc=Nashville%2C%20TN' })
    expect(landingTarget({ ...base, lands: 'compare' })).toEqual({ target: '/rankings/places/compare/louisville-ky-vs-dallas-tx' })
    expect(landingTarget({ ...base, lands: 'event' })).toEqual({ target: '/events/e/one-lou/dallas-linkedin' })
    expect(landingTarget({ ...base, lands: 'page', custom: '/demo/louisville-talent' })).toEqual({ target: '/demo/louisville-talent' })
    expect(landingTarget({ ...base, lands: 'jobs', home: null })).toEqual({ target: null })
  })
  it('a comparison needs a home city and another market, in words', () => {
    expect(landingTarget({ ...base, lands: 'compare', home: null })).toEqual({ error: expect.stringContaining('anchor city') })
    expect(landingTarget({ ...base, lands: 'compare', market: null, marketSlug: null })).toEqual({ error: expect.stringContaining('market') })
    expect(landingTarget({ ...base, lands: 'compare', market: '31140', marketSlug: 'louisville-ky' })).toEqual({ error: expect.stringContaining('another city') })
  })
})

describe('events and links', () => {
  it('an event needs a date and a place', () => {
    expect(parseEvent('', 'x')).toEqual({ error: expect.stringContaining('date') })
    expect(parseEvent('2027-02-12', ' ')).toEqual({ error: expect.stringContaining('where') })
    expect(parseEvent('2027-02-12', 'Old Forester, Chicago')).toEqual({ event: { date: '2027-02-12', place: 'Old Forester, Chicago' } })
  })
  it('keeps the family and event on a stored link, and drops bad ones', () => {
    const links = readCampaignLinks({ campaignLinks: [
      { key: 'a', label: 'A', market: '16980', target: eventPath('s', 'a'), family: '15', event: { date: '2027-02-12', place: 'Chicago' } },
      { key: 'b', label: 'B', market: null, target: null, family: 'x', event: { date: 'soon', place: 'Chicago' } },
    ] })
    expect(links[0]).toEqual({ key: 'a', label: 'A', market: '16980', target: '/events/e/s/a', family: '15', event: { date: '2027-02-12', place: 'Chicago' } })
    expect(links[1]).toEqual({ key: 'b', label: 'B', market: null, target: null })
  })
  it('the campaign link fits a QR code', () => {
    const url = campaignUrl('demo-one-louisville-e8d04', 'chicago-bourbon-night-january')
    expect(url.length).toBeLessThanOrEqual(213)
    expect(qrMatrix(url).length).toBeGreaterThan(20)
  })
  it('labels and guards', () => {
    expect(landingLabel('jobs', 'Louisville')).toBe('Jobs in Louisville')
    expect(landingLabel('compare', null)).toBe('Your region vs. their city')
    expect(isLanding('event')).toBe(true)
    expect(isLanding('nope')).toBe(false)
    expect(isFamily('29')).toBe(true)
  })
})
