import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/http/safe-fetch', () => ({ safeFetch: h.fetch }))
import { fetchArticle, msnArticle } from '@/lib/research/fetch-article'

const URL_ = 'https://www.msn.com/en-us/news/other/a-title/ar-AA2ku6UY'
beforeEach(() => void h.fetch.mockReset())

describe('MSN copies', () => {
  it('knows an MSN article address', () => {
    expect(msnArticle(URL_)).toEqual({ locale: 'en-us', id: 'AA2ku6UY' })
    expect(msnArticle('https://www.msn.com/en-us/news')).toBeNull()
    expect(msnArticle('https://evil.example/www.msn.com/en-us/x/ar-AA1')).toBeNull()
  })
  it('reads the article text and the publisher address', async () => {
    h.fetch.mockResolvedValue(new Response(JSON.stringify({ title: 'A title', body: `<p>First.</p><p>${'word '.repeat(80)}</p>`, sourceHref: 'https://www.wsj.com/a?mod=RSSMSN' })))
    const r = await fetchArticle(URL_)
    expect(r).toMatchObject({ status: 'success', title: 'A title', sourceUrl: 'https://www.wsj.com/a' })
    expect(r.text).toMatch(/^First\. word/)
  })
  it('falls back to the page when that fails', async () => {
    h.fetch.mockResolvedValueOnce(new Response('', { status: 404 })).mockResolvedValueOnce(new Response(`<title>Page</title><body>${'text '.repeat(80)}</body>`))
    expect(await fetchArticle(URL_)).toMatchObject({ status: 'success', title: 'Page' })
  })
})
