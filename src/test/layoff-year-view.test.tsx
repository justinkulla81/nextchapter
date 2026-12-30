import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ notices: [] as unknown[], countsYear: 2026 }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/warn/layoff-pages', () => ({ getPublicNotices: async () => h.notices, noticeDay: (d: Date) => d.toISOString().slice(0, 10) }))
vi.mock('@/lib/warn/layoff-counts', () => ({
  getLayoffCounts: async () => ({
    asOf: 'Jan 5, 2027', filings: { count: 9, workers: 9, since: '' }, layoffsYear: { year: h.countsYear, layoffs: 777, workers: 8888 },
    reportedYear: { count: 0, workers: 0 }, notCounted: { count: 0, workers: 0 },
  }),
}))
vi.mock('@/lib/seo/topic-data', () => ({ noticeCountsByBucket: async () => new Map() }))
vi.mock('@/components/marketing/PublicSiteChrome', () => ({ PublicSiteHeader: () => null, PublicSiteFooter: () => null }))
vi.mock('@/components/capture/PullCta', () => ({ PullTop: () => null }))
vi.mock('@/components/layoffs/LayoffAlertForm', () => ({ LayoffAlertForm: () => null }))
vi.mock('@/components/layoffs/CiteThisData', () => ({ CiteThisData: () => null }))
vi.mock('@/components/layoffs/LayoffNumbersNote', () => ({ LayoffNumbersNote: () => null }))
vi.mock('@/components/seo/FeedLine', () => ({ FeedLine: () => null }))

import { LayoffYearView } from '@/components/layoffs/LayoffYearView'

const notice = (day: string, workers: number) => ({ id: day + workers, state: 'TX', employer: 'Sample Co', slug: 'sample-co', workers, noticeDate: new Date(`${day}T00:00:00Z`), fetchedAt: new Date(`${day}T00:00:00Z`) })
const text = async (year: number) => renderToStaticMarkup(await LayoffYearView({ year })).replace(/<script.*?<\/script>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('a layoff year page after New Year', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T12:00:00Z') })
    h.notices = [notice('2027-01-02', 40), notice('2026-12-31', 100), notice('2026-03-01', 200)]
  })
  afterEach(() => vi.useRealTimers())

  it('counts each year on its own page, in the right tense', async () => {
    const last = await text(2026)
    expect(last).toContain('Employers filed 2 layoff notices dated 2026')
    expect(last).toContain('300 workers')
    expect(last).not.toContain('so far')
    expect(last).not.toContain('current month is partial')
    const now = await text(2027)
    expect(now).toContain('Layoffs 2027: every layoff notice, month by month')
    expect(now).toContain('Employers have filed 1 layoff notice dated 2027')
    expect(now).not.toContain('February')
  })

  it('shows the tracker total only on the page of the year it covers', async () => {
    expect(await text(2026)).toContain('777')
    expect(await text(2027)).not.toContain('777')
    h.countsYear = 2027
    expect(await text(2026)).not.toContain('777')
  })
})
