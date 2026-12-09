import { describe, expect, it } from 'vitest'
import { articleDate, articleDateFromUrl, findRepeat, isStaleArticle, MAX_ARTICLE_AGE_DAYS, readRumorOrDenial } from '@/lib/warn/news-vetting'
import { readLayoffHeadline } from '@/lib/warn/news-headline'

const NOW = Date.UTC(2026, 11, 1, 21, 20) // the run that filed the bad Amazon row, 2026-12-01
const WION = 'https://www.wionews.com/world/is-amazon-cutting-14-000-jobs-company-break-silence-to-viral-layoff-rumours-1775656661914'
const WION_HEADLINE = 'Is Amazon cutting 14,000 jobs? Company break silence to viral layoff rumours'

describe('the article\'s own date', () => {
  it('reads the millisecond timestamp at the end of a WION address (2026-04-08), not the feed date', () => {
    expect(articleDateFromUrl(WION, NOW)?.toISOString().slice(0, 10)).toBe('2026-04-08')
    // The feed dated it 2026-11-26, the day it was re-indexed.
    const feed = new Date(Date.UTC(2026, 10, 26, 19, 3))
    expect(articleDate({ url: WION, publishedAt: feed }, NOW)?.toISOString().slice(0, 10)).toBe('2026-04-08')
  })
  it('reads dates in the path', () => {
    expect(articleDateFromUrl('https://techcrunch.com/2026/12/04/no-amazon-didnt-lay-off-goodreads/', NOW + 8 * 86_400_000)?.toISOString().slice(0, 10)).toBe('2026-12-04')
    expect(articleDateFromUrl('https://www.kuow.org/topics/business/2026-12-01/amazon-lays-off-hundreds', NOW)?.toISOString().slice(0, 10)).toBe('2026-12-01')
    expect(articleDateFromUrl('https://www.geekwire.com/2026/amazon-cuts-hundreds-more-corporate-jobs-in-hr-and-retail/', NOW)).toBeNull()
  })
  it('never reads a date out of an opaque redirect, an article id or a far-future number', () => {
    expect(articleDateFromUrl('https://news.google.com/rss/articles/CBMinwFBVV95cUxOVHBGZVljM0N3bW9zaTRleTllUGNULV9Za0RkVjRHTzVaSWNFaFRwam5VazNTSmlZQlZnMlJzb013TllGaGFHTU5wekp3bWdJSXhwM2xhaFN3MnpSSEhfYUtjdFVFM2hoSEhnSzZDekpVMS1PSWY0Zkt4eW5VM2NlQjZpV2NvaGZGZUp4amprLWNQcUhEZEs1TFpmTmVVUFE?oc=5', NOW)).toBeNull()
    expect(articleDateFromUrl('https://mynorthwest.com/local/amazon-layoff-corporate-employees/4306898', NOW)).toBeNull()
    expect(articleDateFromUrl('https://timesofindia.indiatimes.com/technology/articleshow/136365607.cms', NOW)).toBeNull()
    expect(articleDateFromUrl('https://example.com/story-9999999999999', NOW)).toBeNull()
    expect(articleDateFromUrl('not a url', NOW)).toBeNull()
  })
  it('keeps the feed date when the address agrees or has none', () => {
    const feed = new Date(Date.UTC(2026, 11, 1, 12, 26))
    expect(articleDate({ url: 'https://www.kuow.org/topics/business/2026-12-01/amazon-lays-off', publishedAt: feed }, NOW)).toEqual(feed)
    expect(articleDate({ url: 'https://www.geekwire.com/2026/amazon-cuts/', publishedAt: feed }, NOW)).toEqual(feed)
    expect(articleDate({ url: WION, publishedAt: null }, NOW)?.toISOString().slice(0, 10)).toBe('2026-04-08')
  })
  it('calls a story older than the coverage window stale, and an undated one not', () => {
    expect(isStaleArticle(articleDateFromUrl(WION, NOW), NOW)).toBe(true)
    expect(isStaleArticle(new Date(NOW - 2 * 86_400_000), NOW)).toBe(false)
    expect(isStaleArticle(new Date(NOW - (MAX_ARTICLE_AGE_DAYS + 1) * 86_400_000), NOW)).toBe(true)
    expect(isStaleArticle(null, NOW)).toBe(false)
  })
})

describe('rumours and denials', () => {
  it('skips the WION rumour story, though the headline parser reads a layoff in it', () => {
    expect(readLayoffHeadline(WION_HEADLINE)).not.toBeNull()
    expect(readRumorOrDenial(WION_HEADLINE)).not.toBeNull()
  })
  it('reads a denial in the headline or the lead', () => {
    expect(readRumorOrDenial('Amazon denies report it will cut 14,000 jobs')).toBe('denial')
    expect(readRumorOrDenial('Amazon responds to layoff reports', 'The company said the claims were false and not based in fact.')).toBe('denial')
    expect(readRumorOrDenial('Acme says it has no plans to cut jobs')).toBe('denial')
    expect(readRumorOrDenial('Layoff rumours swirl at Acme')).toBe('rumor')
    expect(readRumorOrDenial('Is Acme laying off 500 workers?')).toBe('rumor')
  })
  it('lets real announcements through, hedged ones included', () => {
    for (const h of [
      'Amazon lays off hundreds in human resources, retail',
      'Amazon could cut hundreds of jobs as company reshapes',
      'Amazon cuts nearly 1,000 jobs, employees say repeated layoffs are hurting morale',
      'Kroger plans to cut 3,000 corporate jobs',
      'Denver startup lays off 40 workers',
    ]) expect(readRumorOrDenial(h)).toBeNull()
  })
})

describe('an old cut reported again', () => {
  const onFile = [
    { id: 'cmu2pnszx00k2scr73otyw309', normalizedEmployer: 'amazon', companyId: 'co_amazon', employees: 14000 },
    { id: 'other', normalizedEmployer: 'acme', companyId: 'co_acme', employees: 14000 },
  ]
  it('finds Amazon\'s October 2025 14,000 for a December story with the same figure, at any date', () => {
    expect(findRepeat(onFile, { keys: ['is amazon', 'amazon'], employees: 14000 })?.id).toBe('cmu2pnszx00k2scr73otyw309')
    expect(findRepeat(onFile, { keys: ['amazon com'], companyId: 'co_amazon', employees: 14000 })?.id).toBe('cmu2pnszx00k2scr73otyw309')
  })
  it('files a different headcount, a different employer, or a story with no headcount', () => {
    expect(findRepeat(onFile, { keys: ['amazon'], employees: 1000 })).toBeNull()
    expect(findRepeat(onFile, { keys: ['globex'], companyId: 'co_globex', employees: 14000 })).toBeNull()
    expect(findRepeat(onFile, { keys: ['amazon'], employees: null })).toBeNull()
  })
})
