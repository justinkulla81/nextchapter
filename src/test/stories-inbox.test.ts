import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ created: [] as Record<string, unknown>[], claims: new Set<string>(), receipts: [] as string[], message: vi.fn(), fetchArticle: vi.fn(), extract: vi.fn() }))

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
    careerStory: { create: async ({ data }: { data: Record<string, unknown> }) => (h.created.push(data), { id: 's1' }) },
  },
}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/google/connection', () => ({ getAllGoogleConnections: vi.fn(), getValidAccessTokenFor: vi.fn() }))
vi.mock('@/lib/google/gmail', () => ({
  listMessagesForSearch: async () => [{ id: 'm1' }],
  getMessageHeaders: async () => ({ id: 'm1', rfcMessageId: '<a@b>', subject: 'Screenshot', from: 'x@example.com' }),
  getMessageWithImages: h.message,
}))
vi.mock('@/lib/inbox/receipts', () => ({ sendReceiptOnce: async (a: { text: string }) => (h.receipts.push(a.text), 'sent') }))
vi.mock('@/lib/inbox/gated-article', () => ({ findGatedLink: async () => null, findScreenshotArticles: async () => [] }))
vi.mock('@/lib/research/fetch-article', () => ({ fetchArticle: h.fetchArticle }))
vi.mock('@/lib/research/news-inbox', () => ({ newsInboxSenders: () => ['x@example.com'] }))
vi.mock('@/lib/news/discover', () => ({ unwrapFeedLink: (u: string) => u }))
vi.mock('@/lib/stories/extract-stories', () => ({ extractStories: h.extract }))

import { sweepStoriesInbox } from '@/lib/stories/stories-inbox'
import { countCited, linkedInProfile, scrub } from '@/lib/stories/story-text'
import { monthlyResearchEmail } from '@/lib/research-notes/monthly-text'

const story = {
  title: 'Referrals beat applications', who: 'A senior marketing leader', story: 'They sent 200 applications and heard little.', outcome: 'They found a role through a former colleague.',
  industry: 'Technology', details: { pay: 'About $150,000 before', dayToDay: '' }, source: { personName: 'Dana Testperson', headline: 'VP Marketing', employer: 'Examplecorp', profileUrl: 'someone', linkIndex: -1 },
  stage: 'landed', themes: ['networking', 'networking'], dos: ['Ask former colleagues for introductions'], donts: ['rely on job boards alone'], sourceKind: 'social_post', concern: '', confidenceScore: 0.9,
}
const identifiers = { people: ['Dana Testperson'], other: ['Examplecorp'] }
const image = { mediaType: 'image/png', base64: 'QUJD' }
const mail = (body: string, extra = {}) => ({ body, images: [], pdfs: [], failed: false, ...extra })

beforeEach(() => {
  h.created.length = 0
  h.receipts.length = 0
  h.claims.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  process.env.ANTHROPIC_API_KEY = 'test'
  h.fetchArticle.mockReset().mockResolvedValue({ status: 'success', title: 'Page', text: 'Full text about Dana Testperson' })
  h.extract.mockReset().mockResolvedValue({ identifiers, stories: [story], summary: '' })
})

describe('stories@ sweep', () => {
  it('files a screenshot once, ready to use, with who told it kept apart', async () => {
    h.message.mockResolvedValue(mail('', { images: [image] }))
    expect(await sweepStoriesInbox('t')).toMatchObject({ emails: 1, stories: 1, needsReview: 0, receipts: 1 })
    expect(h.created[0]).toMatchObject({ stage: 'landed', themes: ['networking'], dos: story.dos, donts: story.donts, status: 'ready', reviewReason: null, industry: 'Technology', details: { pay: 'About $150,000 before' } })
    expect(h.created[0].source).toEqual({ create: { personName: 'Dana Testperson', headline: 'VP Marketing', employer: 'Examplecorp', profileUrl: null, sourceUrl: null, rfcMessageId: '<a@b>' } })
    expect(await sweepStoriesInbox('t')).toMatchObject({ emails: 0, stories: 0 })
  })

  it('keeps the link only in the private source, and never the article text', async () => {
    h.message.mockResolvedValue(mail('https://example.com/dana-testperson-laid-off'))
    await sweepStoriesInbox('t')
    expect(h.created).toHaveLength(1)
    const { source, ...publicPart } = h.created[0]
    expect(source).toMatchObject({ create: { sourceUrl: 'https://example.com/dana-testperson-laid-off' } })
    expect(JSON.stringify(publicPart) + h.receipts.join()).not.toMatch(/example\.com|testperson|Full text/i)
  })

  it('cuts out a name the AI left in, everywhere it appears, and holds the story for review', async () => {
    h.message.mockResolvedValue(mail('', { images: [image] }))
    h.extract.mockResolvedValue({ identifiers: { people: [], other: [] }, summary: '', stories: [{ ...story, story: 'Dana left Examplecorp.', donts: ['work for Examplecorp'], details: { layoff: 'Examplecorp cut a team.' }, concern: 'Testperson is well known.' }] })
    await sweepStoriesInbox('t')
    expect(h.created[0]).toMatchObject({ story: '[removed] left [removed].', donts: ['work for [removed]'], details: { layoff: '[removed] cut a team.' }, dos: story.dos, status: 'review' })
    expect(JSON.stringify({ ...h.created[0], source: null }) + h.receipts.join()).not.toMatch(/Dana|Testperson|Examplecorp/)
  })

  it('says to send a screenshot when it gets only a LinkedIn link', async () => {
    h.message.mockResolvedValue(mail('https://www.linkedin.com/posts/someone_activity-1'))
    h.fetchArticle.mockResolvedValue({ status: 'fetch_failed', title: null, text: null })
    await sweepStoriesInbox('t')
    expect(h.extract).not.toHaveBeenCalled()
    expect(h.receipts[0]).toContain('Send a screenshot with the link')
  })

  it('asks for a resend when the AI fails, and does not retry it', async () => {
    h.message.mockResolvedValue(mail('', { images: [image] }))
    h.extract.mockRejectedValue(new Error('overloaded'))
    expect(await sweepStoriesInbox('t')).toMatchObject({ failed: 1, stories: 0 })
    await sweepStoriesInbox('t')
    expect(h.extract).toHaveBeenCalledTimes(1)
    expect(h.receipts[0]).toContain('Send it again')
  })
})

describe('story helpers', () => {
  it('matches whole words in their own case only', () => {
    expect(scrub(['Will hit the target. Annual plan. José spoke.'], { people: ['Ann', 'José'], other: ['Target'] })).toEqual({ texts: ['Will hit the target. Annual plan. [removed] spoke.'], found: 1 })
  })
  it('accepts only a real profile address', () => {
    expect(linkedInProfile('linkedin.com/in/some-one?x=1')).toBe('https://www.linkedin.com/in/some-one')
    expect(linkedInProfile('Dana Testperson')).toBeNull()
    expect(linkedInProfile('javascript:alert(1)')).toBeNull()
  })
  it('counts only real, different stories', () => {
    expect(countCited([0, 0, 2, 9, -1], 3)).toBe(2)
  })
  it('puts stories in the monthly email, also in a month with no research', () => {
    const { subject, html } = monthlyResearchEmail('January 2027', [], 0, null, {
      count: 4, playbook: { overview: 'Referrals led.', themes: [], dos: [{ point: 'Ask <people>', why: 'w', stories: 3 }], donts: [{ point: 'wait', why: 'w', stories: 1 }] },
    })
    expect(subject).toBe('Your research for January 2027: 4 stories')
    expect(html).toContain('Ask &lt;people&gt;')
    expect(html).toContain("Don't wait")
    expect(html).toContain('(1 story)')
    expect(html).not.toContain('could not be produced')
  })
})
