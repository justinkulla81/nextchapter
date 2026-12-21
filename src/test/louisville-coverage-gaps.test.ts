import { describe, expect, it } from 'vitest'
import { linkInRegion, locsOf, sitemapCandidates } from '@/lib/jobs/employer-sitemap-rules'
import { employerAliasPlace } from '@/lib/jobs/employer-place-aliases'
import { parseJobPostingLd } from '@/lib/jobs/gov-feed-core'

// Louisville coverage gaps (2026-12-21): UofL Health's career-site links carry a space, Phenom pages name the state in full,
// regional links are fetched first, and the crawler's campus and headquarters names are placed.
describe('Louisville coverage gaps', () => {
  it('keeps a sitemap link that has a space in it', () => {
    expect(locsOf('<url><loc>https://careers.uoflhealth.org/jobs/rn-louisville-ky-ref-JR 2026-115924</loc></url>')).toEqual([
      'https://careers.uoflhealth.org/jobs/rn-louisville-ky-ref-JR%202026-115924',
    ])
  })

  it('reads a JobPosting whose region is the state name', () => {
    const page = `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Software Engineer 2', jobLocation: { address: { addressLocality: 'Louisville', addressRegion: 'Kentucky' } }, description: 'x' })}</script>`
    const p = parseJobPostingLd(page)
    expect(p?.state).toBe('KY')
    expect(p?.location).toBe('Louisville, KY')
  })

  it('fetches the region links first, or only', () => {
    const near = 'https://jobs.scionhealth.com/job/louisville/director-nursing/42238/104815096384'
    const pj = 'https://jobs.papajohns.com/job/20916/assistant-manager-us-in-charlestown-905-market-st/'
    const far = 'https://jobs.scionhealth.com/job/dallas/rn/42238/1'
    expect(linkInRegion(near)).toBe(true)
    expect(linkInRegion(pj)).toBe(true)
    expect(linkInRegion(far)).toBe(false)
    expect(sitemapCandidates([far, near], { region: 'first', max: 5 })).toEqual([near, far])
    expect(sitemapCandidates([far, near], { region: 'only', max: 5 })).toEqual([near])
    expect(sitemapCandidates([far, near], { max: 1 })).toEqual([far])
  })

  it('places campus and headquarters names on their own employer only', () => {
    expect(employerAliasPlace('https://uofl.wd1.myworkdayjobs.com/UofLCareerSite/job/x', 'Belknap Campus')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(employerAliasPlace('https://uofl.wd1.myworkdayjobs.com/UofLCareerSite/job/x', 'Non-Campus Other')).toBeNull()
    expect(employerAliasPlace('https://other.wd1.myworkdayjobs.com/x/job/y', 'Health Sciences Center')).toBeNull()
    expect(employerAliasPlace('https://papajohns.wd1.myworkdayjobs.com/x/job/y', 'HQ_Louisville; HQ_Atlanta')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(employerAliasPlace('https://papajohns.wd1.myworkdayjobs.com/x/job/y', 'Store 2_IN/Clarksville/Highway 131')).toEqual({ city: 'Clarksville', state: 'IN' })
  })
})
