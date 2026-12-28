import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  claims: new Set<string>(),
  receipts: [] as string[],
  message: vi.fn(),
  fetchArticle: vi.fn(),
  extract: vi.fn(),
  createRow: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    newsletterMessage: {
      findMany: async ({ where }: { where: { messageId: { in: string[] } } }) => where.messageId.in.filter((k) => h.claims.has(k)).map((messageId) => ({ messageId })),
      createMany: async ({ data }: { data: { messageId: string }[] }) => {
        if (h.claims.has(data[0].messageId)) return { count: 0 }
        h.claims.add(data[0].messageId)
        return { count: 1 }
      },
      deleteMany: async ({ where }: { where: { messageId: string } }) => void h.claims.delete(where.messageId),
    },
    researchLibraryItem: { findMany: async () => [], create: h.createRow },
  },
}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/google/connection', () => ({ getAllGoogleConnections: vi.fn(), getValidAccessTokenFor: vi.fn() }))
vi.mock('@/lib/google/gmail', () => ({
  listMessagesForSearch: async () => [{ id: 'm1' }],
  getMessageHeaders: async () => ({ id: 'm1', rfcMessageId: '<a@b>', subject: 'Worth keeping', from: 'x@example.com' }),
  getMessageWithImages: h.message,
}))
vi.mock('@/lib/inbox/receipts', () => ({ sendReceiptOnce: async (a: { text: string }) => (h.receipts.push(a.text), 'sent') }))
vi.mock('@/lib/inbox/gated-article', () => ({ findGatedLink: async () => null, findScreenshotArticles: async () => [] }))
vi.mock('@/lib/research/fetch-article', () => ({ fetchArticle: h.fetchArticle }))
vi.mock('@/lib/research/news-inbox', () => ({ newsInboxSenders: () => ['x@example.com'] }))
vi.mock('@/lib/news/discover', () => ({ unwrapFeedLink: (u: string) => u }))
vi.mock('@/lib/research-notes/extract-notes', () => ({ extractResearchNotes: h.extract }))

import { sweepResearchInbox } from '@/lib/research-notes/research-inbox'

const recent = new Date().getUTCFullYear().toString()
const note = { sourceIndex: 0, title: 'A study', summary: 'It found X.', facts: ['X rose 3%.'], subject: 'ai', publisher: 'NBER', published: recent, sourceKind: 'academic', credible: true, reportWorthy: true, reason: 'Useful.', confidenceScore: 0.9 }
const mail = (body: string, extra = {}) => ({ body, images: [], pdfs: [], failed: false, ...extra })

beforeEach(() => {
  h.created.length = 0
  h.receipts.length = 0
  h.claims.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  process.env.ANTHROPIC_API_KEY = 'test'
  h.fetchArticle.mockReset().mockResolvedValue({ status: 'success', title: 'Page', text: 'Full text' })
  h.extract.mockReset().mockResolvedValue([note])
  h.createRow.mockReset().mockImplementation(async ({ data }) => (h.created.push(data), { id: 'r1' }))
})

describe('research@ sweep', () => {
  it('files a paper once, marked for the report, and never public or in an email', async () => {
    h.message.mockResolvedValue(mail('https://example.com/paper'))
    expect(await sweepResearchInbox('t')).toMatchObject({ emails: 1, notes: 1, forReport: 1, failed: 0, receipts: 1 })
    expect(h.created[0]).toMatchObject({ url: 'https://example.com/paper#nc-research', discoveryTopic: 'Sent to research@ · ai', digestAudiences: [], forReport: true, needsReview: false, newsSource: 'NBER' })
    expect(h.created[0]).not.toHaveProperty('newsKind')
    expect(await sweepResearchInbox('t')).toMatchObject({ emails: 0, notes: 0 })
  })

  it('still saves a link it cannot read, without asking the AI about nothing', async () => {
    h.message.mockResolvedValue(mail('https://example.com/paywalled'))
    h.fetchArticle.mockResolvedValue({ status: 'parse_failed', title: 'Behind a wall', text: null })
    await sweepResearchInbox('t')
    expect(h.extract).not.toHaveBeenCalled()
    expect(h.created[0]).toMatchObject({ title: 'Behind a wall', needsReview: true, fetchFailed: true, forReport: false })
    expect(h.receipts[0]).toContain('only the link is saved')
  })

  it('keeps the source text when the AI fails, and does not retry it', async () => {
    h.message.mockResolvedValue(mail('https://example.com/paper'))
    h.extract.mockRejectedValue(new Error('overloaded'))
    await sweepResearchInbox('t')
    expect(h.created[0]).toMatchObject({ fetchedContent: 'Full text', needsReview: true })
    await sweepResearchInbox('t')
    expect(h.extract).toHaveBeenCalledTimes(1)
  })

  it('tries again when Gmail did not return the message', async () => {
    h.message.mockResolvedValueOnce(mail('', { failed: true })).mockResolvedValueOnce(mail('https://example.com/paper'))
    expect(await sweepResearchInbox('t')).toMatchObject({ failed: 1, notes: 0 })
    expect(await sweepResearchInbox('t')).toMatchObject({ failed: 0, notes: 1 })
  })

  it('says so in the receipt when saving fails', async () => {
    h.message.mockResolvedValue(mail('https://example.com/paper'))
    h.createRow.mockRejectedValue(new Error('db down'))
    expect(await sweepResearchInbox('t')).toMatchObject({ failed: 1, notes: 0 })
    expect(h.receipts[0]).toContain('Send it again as a new email.')
  })
})
