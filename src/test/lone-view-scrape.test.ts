import { describe, expect, it } from 'vitest'
import { isLoneViewScrapeVisit, notLoneViewScrapeSql } from '@/lib/http/lone-view-scrape'

const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36'
const scrape = { views: 1, firstPath: '/jobs/cmuzssezy0mssjq0640voiqxq', userAgent: WIN, referrer: null, hasAccount: false }

describe('lone-view scraper', () => {
  it('drops one lone view of a deep page on Windows Chrome with no referrer', () => {
    expect(isLoneViewScrapeVisit(scrape)).toBe(true)
    // 2026-12-05: the same scraper following the "Get my plan" link on every public page.
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: '/onboarding/desire?from=top_fabletics&goal=market-reality' })).toBe(true)
    // Any page it lands on next.
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: '/employers/xai' })).toBe(true)
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: '/jobs/cmuzssezy0mssjq0640voiqxq?utm_source=chatgpt.com' })).toBe(true)
  })

  it('keeps anyone who did more, came from somewhere, is signed in, or typed the homepage', () => {
    expect(isLoneViewScrapeVisit({ ...scrape, views: 2 })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, referrer: 'https://www.google.com/' })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, hasAccount: true })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: '/' })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: '/?utm_source=linkedin' })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, firstPath: null })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1' })).toBe(false)
    expect(isLoneViewScrapeVisit({ ...scrape, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36' })).toBe(false)
  })

  it('uses the same homepage and browser rule in SQL', () => {
    const sql = notLoneViewScrapeSql.sql
    expect(sql).toContain(`"path" !~ '^/(\\?|$)'`)
    expect(sql).toContain(`'^Mozilla/5\\.0 \\(Windows NT 10\\.0; Win64; x64\\) .*Chrome/'`)
    expect(sql).toContain('NOT EXISTS')
  })
})
