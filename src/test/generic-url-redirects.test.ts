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

// 404 alerts 2026-12-20: a state's postal code where a page wants its name, the bare portal app address, and the guesses near them.
describe('state, portal and feed addresses', () => {
  it('each redirects to a real page', async () => {
    const config = (await import('../../next.config')).default
    const redirects = (await config.redirects?.()) ?? []
    const by = (s: string) => redirects.find((r) => r.source === s)?.destination
    const family = 'economic-development|events|higher-education|job-centers|nonprofits|places|rapid-response|unemployment-benefits|workforce-boards'
    expect(by(`/:family(${family})/ky/:rest*`)).toBe('/:family/kentucky/:rest*')
    expect(by(`/:family(${family})/dc/:rest*`)).toBe('/:family/district-of-columbia/:rest*')
    expect(by('/:family(data|feeds)/layoffs/ky/:rest*')).toBe('/:family/layoffs/kentucky/:rest*')
    expect(by('/resources/warn-act/texas')).toBe('/resources/warn-act')
    expect(by('/resources/warn-act/california')).toBeUndefined()
    expect(by('/i')).toBe('/i/login')
    expect(by('/sitemap.rss')).toBe('/feeds/layoffs')
  })
})

// 404 alert 2026-12-30: pay and skills data guessed under /data, where the layoff data lives.
describe('pay and skills data guessed under /data', () => {
  it('each redirects to its page', async () => {
    const config = (await import('../../next.config')).default
    const redirects = (await config.redirects?.()) ?? []
    const by = (s: string) => redirects.find((r) => r.source === s)?.destination
    expect(by('/data/ai-skills-salary')).toBe('/resources/ai-skills-pay-premium')
    expect(by('/data/ai-skills')).toBe('/resources/ai-skills-pay-premium')
    expect(by('/data/skills')).toBe('/resources/pay-data/skills')
    expect(by('/data/pay-data')).toBe('/resources/pay-data')
    expect(by('/data/salaries')).toBe('/salaries')
  })
})
