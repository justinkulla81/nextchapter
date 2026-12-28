import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ bing: vi.fn(), google: vi.fn(), fetchArticle: vi.fn(), stream: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/news/discover', () => ({ searchTopic: h.bing, searchGoogleNews: h.google }))
vi.mock('@/lib/research/fetch-article', () => ({ fetchArticle: h.fetchArticle }))
vi.mock('@/lib/anthropic', () => ({ logCacheUsage: vi.fn(), getAnthropicClient: () => ({ messages: { stream: (p: unknown) => ({ finalMessage: () => h.stream(p) }) } }) }))

import { findArticle, findGatedLink, findScreenshotArticles } from '@/lib/inbox/gated-article'
import { headlineFromUrl, jsonObject, sameHeadline } from '@/lib/inbox/gated-article-text'

const HEAD = 'AI’s Impact on Jobs Is Becoming Clearer'
const WSJ = 'https://www.wsj.com/tech/ai/ais-impact-on-jobs-is-becoming-clearer-14191e1a'
const hit = (o = {}) => ({ url: WSJ, title: HEAD, description: 'Senior workers are winning, junior workers are losing.', source: 'The Wall Street Journal', imageUrl: null, publishedAt: null, ...o })
const lead = { headline: HEAD, publisher: 'The Wall Street Journal', shown: 'Chart: nonresidential about 110 thousand jobs.' }
const blocked = { status: 'fetch_failed', title: null, text: null, image: null, error: '401' }
const reply = (json: unknown, urls: string[] = []) => ({ stop_reason: 'end_turn', usage: {}, content: [{ type: 'web_search_tool_result', content: urls.map((url) => ({ url })) }, { type: 'text', text: JSON.stringify(json) }] })

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.bing.mockReset().mockResolvedValue([hit()])
  h.google.mockReset().mockResolvedValue([])
  h.fetchArticle.mockReset().mockResolvedValue(blocked)
  h.stream.mockReset().mockResolvedValue(reply({ url: null, publisher: null, points: [] }))
})

describe('matching', () => {
  it('matches the same headline and not a related one', () => {
    expect(sameHeadline(HEAD, "AI's impact on jobs is becoming clearer")).toBe(true)
    expect(sameHeadline(HEAD, 'How layoffs may be hiding AI’s quieter job-market impact')).toBe(false)
    expect(sameHeadline('Layoffs rise', 'Layoffs rise')).toBe(false)
  })
  it('reads the headline out of an address', () => {
    expect(sameHeadline(headlineFromUrl(WSJ)!, HEAD)).toBe(true)
    expect(headlineFromUrl('https://www.bloomberg.com/news')).toBeNull()
    expect(headlineFromUrl('not a link')).toBeNull()
  })
  it('reads JSON with words around it', () => {
    expect(jsonObject('Here: {"a":{"b":1}} (see {x})')).toEqual({ a: { b: 1 } })
    expect(jsonObject('none')).toBeNull()
  })
})

describe('findArticle', () => {
  it('returns what is known when the article is gated', async () => {
    const a = await findArticle(lead, 'news')
    expect(a).toMatchObject({ url: WSJ, full: false, title: HEAD })
    expect(a!.text).toMatch(/^\[Partial:/)
    expect(a!.text).toContain('about 110 thousand')
    expect(a!.text).toContain('Senior workers are winning')
  })
  it('uses a readable copy with the same headline, and skips the paid search', async () => {
    h.bing.mockResolvedValue([hit(), hit({ url: 'https://finance.yahoo.com/x', source: 'Yahoo' })])
    h.fetchArticle.mockImplementation(async (u: string) => (u.includes('yahoo') ? { status: 'success', title: `${HEAD} - Yahoo`, text: 'x'.repeat(2000), image: null } : blocked))
    expect(await findArticle(lead, 'news')).toMatchObject({ url: WSJ, full: true })
    expect(h.stream).not.toHaveBeenCalled()
  })
  it('reads an MSN copy and keeps the publisher and its address', async () => {
    h.bing.mockResolvedValue([hit({ url: 'https://www.msn.com/en-us/news/other/x/ar-AA2ku6UY', source: 'The Wall Street Journal on MSN' })])
    h.fetchArticle.mockResolvedValue({ status: 'success', title: 'AI’s impact on jobs is becoming clearer', text: 'x'.repeat(2000), image: null, sourceUrl: WSJ })
    expect(await findArticle({ ...lead, publisher: null }, 'news')).toMatchObject({ url: WSJ, publisher: 'The Wall Street Journal', full: true })
  })
  it('does not take a page with another headline for the article', async () => {
    h.fetchArticle.mockResolvedValue({ status: 'success', title: 'The Wall Street Journal home page', text: 'x'.repeat(5000), image: null })
    expect(await findArticle(lead, 'news')).toMatchObject({ full: false })
  })
  it('keeps only facts whose source the search returned', async () => {
    h.stream.mockResolvedValue(reply({ url: 'https://invented.example/a', points: [{ text: 'Real fact', source: 'https://a.example/s' }, { text: 'Made up', source: 'https://b.example/s' }] }, ['https://www.a.example/s/']))
    const a = await findArticle(lead, 'news')
    expect(a!.text).toContain('Real fact')
    expect(a!.text).not.toContain('Made up')
    expect(a!.url).toBe(WSJ)
  })
  it('falls back to the screenshot when every lookup fails', async () => {
    h.bing.mockRejectedValue(new Error('down'))
    h.google.mockRejectedValue(new Error('down'))
    h.stream.mockRejectedValue(new Error('down'))
    expect(await findArticle(lead, 'news')).toMatchObject({ url: null, full: false })
  })
})

describe('links and screenshots', () => {
  it('finds a gated link from its address, and never looks up a LinkedIn post', async () => {
    expect(await findGatedLink(WSJ, 'Access to this page has been denied', 'news')).toMatchObject({ url: WSJ, full: false })
    h.bing.mockClear()
    expect(await findGatedLink('https://www.linkedin.com/posts/someone-i-was-laid-off-today-and-here-is-why', null, 'stories')).toBeNull()
    expect(h.bing).not.toHaveBeenCalled()
  })
  it('returns nothing for a screenshot with no article, without searching', async () => {
    h.stream.mockResolvedValue({ usage: {}, parsed_output: { articles: [] } })
    expect(await findScreenshotArticles([{ mediaType: 'image/png', base64: 'QUJD' }], 'advice')).toEqual([])
    expect(h.bing).not.toHaveBeenCalled()
  })
})
