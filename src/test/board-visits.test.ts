import { describe, expect, it } from 'vitest'
import { acceptBoardVisitSource, boardVisitLabel, boardVisitSource, partnerHosts } from '@/lib/regions/board-visits'

const partners = partnerHosts(['https://liveinlou.com', 'https://www.liveinlou.com'])

describe('board visit sources', () => {
  it('reads the partner hosts once each', () => {
    expect(partners).toEqual(['liveinlou.com'])
  })
  it('puts a campaign tag first, then the referring site', () => {
    expect(boardVisitSource({ search: '?nc_link=dallas-ad&utm_source=x', referrer: 'https://www.google.com/', partners })).toBe('link:dallas-ad')
    expect(boardVisitSource({ search: '?utm_source=newsletter&utm_campaign=Louisville KY', referrer: '', partners })).toBe('utm:louisville-ky')
    expect(boardVisitSource({ search: '', referrer: 'https://www.liveinlou.com/jobs', partners })).toBe('site:liveinlou.com')
    expect(boardVisitSource({ search: '', referrer: 'https://jobs.liveinlou.com/', partners })).toBe('site:liveinlou.com')
    expect(boardVisitSource({ search: '', referrer: 'https://www.google.com/', partners })).toBe('search')
    expect(boardVisitSource({ search: '', referrer: 'https://l.facebook.com/', partners })).toBe('social')
    expect(boardVisitSource({ search: '', referrer: 'https://t.co/abc', partners })).toBe('social')
    expect(boardVisitSource({ search: '', referrer: 'https://launchyournextchapter.com/jobs', partners })).toBe('nextchapter')
    expect(boardVisitSource({ search: '', referrer: 'https://example.org/', partners })).toBe('other')
    expect(boardVisitSource({ search: '', referrer: '', partners })).toBe('direct')
  })
  it('accepts only known buckets, the region partners and clean tags', () => {
    expect(acceptBoardVisitSource('search', partners)).toBe('search')
    expect(acceptBoardVisitSource('site:liveinlou.com', partners)).toBe('site:liveinlou.com')
    expect(acceptBoardVisitSource('site:evil.com', partners)).toBeNull()
    expect(acceptBoardVisitSource('utm:ok-tag', partners)).toBe('utm:ok-tag')
    expect(acceptBoardVisitSource('utm:Bad Tag', partners)).toBeNull()
    expect(acceptBoardVisitSource('email@x.com', partners)).toBeNull()
    expect(acceptBoardVisitSource(42, partners)).toBeNull()
  })
  it('labels sources for the report', () => {
    expect(boardVisitLabel('link:dallas', [{ key: 'dallas', label: 'Dallas ad' }])).toBe('Campaign link: Dallas ad')
    expect(boardVisitLabel('utm:newsletter', [])).toBe('Tagged link: newsletter')
    expect(boardVisitLabel('direct', [])).toBe('Direct, bookmarks and apps')
  })
})
