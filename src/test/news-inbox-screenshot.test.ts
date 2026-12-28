import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ created: [] as Record<string, unknown>[], claims: new Set<string>(), receipts: [] as string[], ids: ['m1'], message: vi.fn(), shots: vi.fn(), gated: vi.fn(), route: vi.fn(), fetchArticle: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    newsletterMessage: {
      findMany: async ({ where }: { where: { messageId: { in: string[] } } }) => where.messageId.in.filter((k) => h.claims.has(k)).map((messageId) => ({ messageId })),
      createMany: async ({ data }: { data: { messageId: string }[] }) => (h.claims.has(data[0].messageId) ? { count: 0 } : (h.claims.add(data[0].messageId), { count: 1 })),
    },
    researchLibraryItem: { findFirst: async () => null, findMany: async () => [], create: async ({ data }: { data: Record<string, unknown> }) => (h.created.push(data), { id: 'r' }) },
  },
}))
vi.mock('@/lib/google/connection', () => ({ getAllGoogleConnections: vi.fn(), getValidAccessTokenFor: vi.fn() }))
vi.mock('@/lib/google/gmail', () => ({
  listMessagesForSearch: async () => h.ids.map((id) => ({ id })),
  getMessageHeaders: async (_t: string, id: string) => ({ id, rfcMessageId: '<same@mail>', subject: 'Screenshot', from: 'x@example.com' }),
  getMessageWithImages: h.message,
}))
vi.mock('@/lib/inbox/receipts', () => ({ sendReceiptOnce: async (a: { text: string }) => (h.receipts.push(a.text), 'sent') }))
vi.mock('@/lib/inbox/gated-article', () => ({ findScreenshotArticles: h.shots, findGatedLink: h.gated }))
vi.mock('@/lib/research/fetch-article', () => ({ fetchArticle: h.fetchArticle }))
vi.mock('@/lib/research/route-news', () => ({ routeNewsItem: h.route }))
vi.mock('@/lib/news/discover', () => ({ unwrapFeedLink: (u: string) => u }))

import { sweepNewsInbox } from '@/lib/research/news-inbox'

const image = { mediaType: 'image/png', base64: 'QUJD' }
const article = { title: 'AI’s Impact on Jobs Is Becoming Clearer', publisher: 'The Wall Street Journal', url: 'https://www.wsj.com/a', text: '[Partial: gated]', full: false, image: null }
// The most eager routing there is: a partial article must still not go out on its own.
const routed = { relevant: true, political: false, tone: 'neutral', reason: 'Strong.', summary: 'Senior workers gain, junior workers lose.', report: true, website: true, weekly: true, audiences: ['CANDIDATE'], newsTitle: 'AI’s effect on jobs', newsBlurb: 'b', newsTags: [], bucket: 'MARKET_BRIEF', credibilityTier: 'recognized', confidenceScore: 0.95 }

beforeEach(() => {
  h.created.length = 0
  h.receipts.length = 0
  h.claims.clear()
  h.ids = ['m1']
  process.env.ANTHROPIC_API_KEY = 'test'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  h.message.mockReset().mockResolvedValue({ body: '', images: [image], pdfs: [], failed: false })
  h.shots.mockReset().mockResolvedValue([article])
  h.gated.mockReset().mockResolvedValue(null)
  h.route.mockReset().mockResolvedValue(routed)
  h.fetchArticle.mockReset().mockResolvedValue({ status: 'fetch_failed', title: null, text: null, image: null, error: '401' })
})

describe('news@ screenshots', () => {
  it('files the article, for the report but never live or emailed, and says what it found', async () => {
    expect(await sweepNewsInbox('t')).toMatchObject({ emails: 1, articles: 1, forReport: 1, published: 0, forWeekly: 0 })
    expect(h.created[0]).toMatchObject({ url: article.url, forReport: true, newsPublishedAt: null, digestAudiences: [], needsReview: true })
    expect(h.receipts[0]).toContain('https://www.wsj.com/a')
    expect(h.receipts[0]).toContain('Senior workers gain')
    expect(h.receipts[0]).toContain('The article is gated')
  })
  it('reads one email once though two mailboxes hold a copy', async () => {
    await sweepNewsInbox('t')
    h.ids = ['copy']
    await sweepNewsInbox('t')
    expect(h.shots).toHaveBeenCalledTimes(1)
    expect(h.receipts).toHaveLength(1)
  })
  it('files an unreadable screenshot for a person and does not retry', async () => {
    h.shots.mockRejectedValue(new Error('overloaded'))
    await sweepNewsInbox('t')
    await sweepNewsInbox('t')
    expect(h.shots).toHaveBeenCalledTimes(1)
    expect(h.created).toHaveLength(1)
    expect(h.created[0]).toMatchObject({ needsReview: true, fetchFailed: true })
  })
  it('says so when the screenshot shows no article', async () => {
    h.shots.mockResolvedValue([])
    await sweepNewsInbox('t')
    expect(h.created).toHaveLength(0)
    expect(h.receipts[0]).toContain('No article headline could be read')
  })
  it('looks up a gated link with the screenshot sent beside it', async () => {
    h.message.mockResolvedValue({ body: 'https://www.wsj.com/a', images: [image], pdfs: [], failed: false })
    h.gated.mockResolvedValue(article)
    await sweepNewsInbox('t')
    expect(h.gated).toHaveBeenCalledWith('https://www.wsj.com/a', null, 'news', [image])
    expect(h.created[0]).toMatchObject({ newsPublishedAt: null, forReport: true })
  })
  it('tries again when Gmail did not return the message', async () => {
    h.message.mockResolvedValueOnce({ body: null, images: [], pdfs: [], failed: true })
    expect(await sweepNewsInbox('t')).toMatchObject({ failed: 1, articles: 0 })
    expect(await sweepNewsInbox('t')).toMatchObject({ failed: 0, articles: 1 })
  })
})
