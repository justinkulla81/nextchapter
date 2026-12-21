import { describe, expect, it } from 'vitest'

// Addresses crawlers and new visitors guess on any company site must land on a real page, not a 404.
const GUESSED = ['/about-us', '/team', '/contact-us', '/partners', '/sponsorship', '/speakers', '/call-for-speakers', '/cfp', '/organizers', '/organisers', '/login', '/signup', '/privacy', '/terms-of-service', '/help', '/support', '/blog', '/sitemap', '/noexperience/employers']

describe('guessed addresses', () => {
  it('each redirects', async () => {
    const config = (await import('../../next.config')).default
    const sources = new Set(((await config.redirects?.()) ?? []).map((r) => r.source))
    expect(GUESSED.filter((u) => !sources.has(u))).toEqual([])
  })
})

// 404 alerts 2026-12-20: a state's postal code under /places, and the bare portal app address.
describe('place and portal addresses', () => {
  it('redirects /places/<code>/... to the state name and /i to its sign-in', async () => {
    const config = (await import('../../next.config')).default
    const redirects = (await config.redirects?.()) ?? []
    const by = (s: string) => redirects.find((r) => r.source === s)?.destination
    expect(by('/places/ky/:path+')).toBe('/places/kentucky/:path+')
    expect(by('/places/dc/:path+')).toBe('/places/district-of-columbia/:path+')
    expect(by('/i')).toBe('/i/login')
  })
})
