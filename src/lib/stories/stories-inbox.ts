import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { getAllGoogleConnections, getValidAccessTokenFor } from '@/lib/google/connection'
import { getMessageHeaders, getMessageWithImages, listMessagesForSearch } from '@/lib/google/gmail'
import { LIST_EMAILS, nextToHandle, ownerMailQuery } from '@/lib/inbox/address-query'
import { sendReceiptOnce } from '@/lib/inbox/receipts'
import { findGatedLink, findScreenshotArticles } from '@/lib/inbox/gated-article'
import { fetchArticle } from '@/lib/research/fetch-article'
import { pdfText } from '@/lib/research/pdf-text'
import { extractNewsLinks } from '@/lib/research/news-inbox-text'
import { newsInboxSenders } from '@/lib/research/news-inbox'
import { unwrapFeedLink } from '@/lib/news/discover'
import { extractStories, type StoryExtraction } from './extract-stories'
import { DETAIL_KEYS, STORIES_ADDRESS, type StoryDetails, hasLinkedInLink, linkedInProfile, scrub, storiesReceiptText, type StoryReceiptItem } from './story-text'

// stories@launchyournextchapter.com (owner request, 2026-12-24): screenshots and articles of people talking about being laid off,
// searching, finding a job or looking back. An alias on a connected Google mailbox like advice@ and research@, found by a Gmail
// search (read-only). Each person's story becomes one CareerStory row in our words, with nobody identifiable. Who told it and
// the link go in CareerStorySource (owner request, 2026-12-24), which only the admin page shows; they are never logged, sent to PostHog or
// put in a receipt. The source text and screenshot are not stored: the original stays in the owner's own mailbox.
//
// Reads per run (every 5 minutes): one Gmail search per mailbox and a NewsletterMessage lookup of at most 50 ids when it finds
// mail. Well under 1 MB a day. The AI runs once per email, never on a retry loop.

const LOOKBACK = '3d'
const MAX_EMAILS = 10
const MAX_LINKS = 3
const MAX_PDFS = 3
/** A long post is often sent as several screenshots. */
const MAX_IMAGES = 10
const SOURCE_CHARS = 30_000
const FETCH_MS = 15_000
const TIME_BUDGET_MS = 60_000

export interface StoriesInboxResult { emails: number; stories: number; needsReview: number; failed: number; receipts: number }
const emptyResult = (): StoriesInboxResult => ({ emails: 0, stories: 0, needsReview: 0, failed: 0, receipts: 0 })

const claimKey = (rfc: string | null, id: string) => `stories-inbox:${(rfc ?? `gmail:${id}`).slice(0, 300)}`
const seenKey = (id: string) => `stories-seen:${id}`

/** Reads one mailbox's new stories@ mail from the owner and files the stories in it. */
export async function sweepStoriesInbox(accessToken: string): Promise<StoriesInboxResult> {
  const result = emptyResult()
  if (!process.env.ANTHROPIC_API_KEY) return result
  const listed = await listMessagesForSearch(accessToken, ownerMailQuery(STORIES_ADDRESS, newsInboxSenders(), LOOKBACK), LIST_EMAILS)
  if (!listed.length) return result
  const seen = new Set(
    (await prisma.newsletterMessage.findMany({ where: { messageId: { in: listed.map((m) => seenKey(m.id)) } }, select: { messageId: true } })).map((r) => r.messageId),
  )
  const markSeen = (id: string) => prisma.newsletterMessage.createMany({ data: [{ messageId: seenKey(id), events: 0 }], skipDuplicates: true })

  const startedAt = Date.now()
  for (const m of nextToHandle(listed, (x) => seen.has(seenKey(x.id)), MAX_EMAILS)) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break
    const headers = await getMessageHeaders(accessToken, m.id).catch(() => null)
    if (!headers) continue // a Gmail hiccup: the next run tries again
    // One filing per email, however many mailboxes hold a copy: claimed on the RFC Message-ID every copy shares.
    const key = claimKey(headers.rfcMessageId, m.id)
    const { count } = await prisma.newsletterMessage.createMany({ data: [{ messageId: key, events: 0 }], skipDuplicates: true })
    if (count === 0) {
      await markSeen(m.id)
      continue
    }
    const content = await getMessageWithImages(accessToken, m.id, { maxImages: MAX_IMAGES, maxPdfs: MAX_PDFS }).catch(() => null)
    if (!content || content.failed) {
      // Nothing was read or filed: give the claim back so the next run tries again.
      console.error('stories@: could not read email', m.id)
      await prisma.newsletterMessage.deleteMany({ where: { messageId: key } }).catch(() => {})
      result.failed++
      continue
    }
    const items: StoryReceiptItem[] = []
    let problems: string[]
    try {
      problems = await fileEmail(m.id, headers.rfcMessageId, headers.subject, content, result, items)
    } catch (err) {
      // The claim is kept: a retry would run the AI again every 5 minutes. The receipt says to resend it.
      console.error('stories@: could not file email', m.id, err instanceof Error ? err.message : 'unknown error')
      problems = ['Something went wrong while reading it, so part or all of it is missing. Send it again as a new email.']
      result.failed++
    }
    result.emails++
    const sent = await sendReceiptOnce({ message: headers, address: 'stories', text: storiesReceiptText(items, problems), extra: { stories: items.length } })
    if (sent === 'sent') result.receipts++
    await markSeen(m.id)
  }
  return result
}

/** Files the stories in one email. Returns what could not be read, in plain words for the receipt. */
async function fileEmail(
  messageId: string,
  rfcMessageId: string | null,
  subject: string | null,
  content: Awaited<ReturnType<typeof getMessageWithImages>>,
  result: StoriesInboxResult,
  items: StoryReceiptItem[],
): Promise<string[]> {
  const text = content.body ?? ''
  const links = extractNewsLinks(text, unwrapFeedLink).slice(0, MAX_LINKS)
  const problems: string[] = []

  const pages = await Promise.all(
    links.map(async (url) => {
      const r = await Promise.race([
        fetchArticle(url, { maxChars: SOURCE_CHARS, timeoutMs: FETCH_MS }).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), FETCH_MS + 5_000)),
      ])
      if (r?.status === 'success' && r.text) return { title: r.title, text: r.text }
      const found = await findGatedLink(url, r?.title ?? null, 'stories', links.length === 1 ? content.images : [])
      if (found) return { title: found.title, text: found.text }
      problems.push(
        hasLinkedInLink(url)
          ? 'LinkedIn pages need a login, so this post could not be read. Send a screenshot with the link in the same email, and both are kept.'
          : `This page could not be read (paywall or blocked): ${url}. Send a screenshot or paste the text.`,
      )
      return null
    }),
  )
  const pdfs = await Promise.all(
    content.pdfs.map(async (p) => {
      const t = await pdfText(p.bytes, SOURCE_CHARS).catch(() => null)
      if (!t) problems.push(`The PDF ${p.filename} has no readable text. Send screenshots of it.`)
      return t ? { title: null, text: t } : null
    }),
  )
  // A screenshot of a published article: find it, so more of the story and its link are kept. A social post is never looked up.
  const shots = links.length || content.pdfs.length ? [] : await findScreenshotArticles(content.images, 'stories').catch(() => [])
  links.push(...shots.flatMap((a) => (a.url ? [a.url] : [])))
  const articles = [...pages, ...pdfs, ...shots].filter((a): a is NonNullable<typeof a> => !!a)

  const hasOwnText = text.replace(/https?:\/\/\S+/g, '').trim().length >= 40
  if (!content.images.length && !articles.length && !hasOwnText) {
    if (!problems.length) problems.push('It had no screenshot, article or text to read. Send it again with the story in it.')
    return problems
  }

  const extracted: StoryExtraction = await extractStories({ subject, text, images: content.images, articles, links })
  for (const [n, s] of extracted.stories.entries()) {
    const lists = [s.dos, s.donts]
    // Whoever told it is checked for too, even if the model forgot to list them.
    const ids = { people: [...extracted.identifiers.people, s.source.personName], other: [...extracted.identifiers.other, s.source.employer] }
    const { texts, found } = scrub([s.title, s.who, s.story, s.outcome, s.industry, ...DETAIL_KEYS.map((k) => s.details[k] ?? ''), ...lists.flat()].map((t) => t.trim()), ids)
    const [title, who, story, outcome, industry, ...tail] = texts
    const details: StoryDetails = Object.fromEntries(DETAIL_KEYS.map((k, i) => [k, tail[i]]).filter(([, v]) => v))
    const rest = tail.slice(DETAIL_KEYS.length)
    const dos = rest.slice(0, s.dos.length)
    const donts = rest.slice(s.dos.length)
    const reviewReason =
      [
        found && 'A name or employer was cut out of the text automatically, so check it reads right.',
        s.concern.trim(),
        s.confidenceScore < 0.6 && 'It was hard to read, so it may not be accurate.',
      ].filter(Boolean).join(' ') || null
    const themes = [...new Set(s.themes)]
    // The concern is about the source, so it gets the same check as the story.
    const safeReason = reviewReason && scrub([reviewReason], ids).texts[0]
    const row = await prisma.careerStory.create({
      data: {
        gmailMessageId: messageId, n, stage: s.stage, title, who: who.replace(/\.$/, ''), story, outcome: outcome || null, industry: industry || null, details, themes, dos, donts,
        sourceKind: s.sourceKind, reviewReason: safeReason, status: safeReason ? 'review' : 'ready',
        source: {
          create: {
            personName: s.source.personName.trim() || null,
            headline: s.source.headline.trim() || null,
            employer: s.source.employer.trim() || null,
            profileUrl: linkedInProfile(s.source.profileUrl),
            // One link and one story: it is that link, whatever the model said.
            sourceUrl: links[s.source.linkIndex] ?? (links.length === 1 && extracted.stories.length === 1 ? links[0] : null),
            rfcMessageId,
          },
        },
      },
      select: { id: true },
    })
    result.stories++
    if (safeReason) result.needsReview++
    items.push({ title, who: who.replace(/\.$/, ''), story, stage: s.stage, industry: industry || null, details, themes, dos, donts, reviewReason: safeReason })
    captureServerEvent('cron', 'career_story_filed', { storyId: row.id, stage: s.stage, themes, sourceKind: s.sourceKind, needsReview: !!safeReason, gmailMessageId: messageId })
  }
  if (!extracted.stories.length) {
    problems.push(extracted.summary.trim() || 'Nobody in it tells their own story.')
    // LinkedIn often answers with a sign-in page, which reads fine and says nothing.
    if (!content.images.length && links.some(hasLinkedInLink)) problems.push('LinkedIn may have shown only its sign-in page. Send a screenshot of the post along with the link.')
  }
  return problems
}

/** stories@ is an alias on the company mailbox and the owner's Sent folder holds a copy too, so every mailbox is read. */
export async function sweepStoriesInboxAllMailboxes(): Promise<StoriesInboxResult & { mailboxes: number }> {
  const total = { ...emptyResult(), mailboxes: 0 }
  for (const connection of await getAllGoogleConnections()) {
    try {
      const r = await sweepStoriesInbox(await getValidAccessTokenFor(connection))
      total.mailboxes++
      for (const k of Object.keys(r) as (keyof StoriesInboxResult)[]) total[k] += r[k]
    } catch (err) {
      total.failed++
      console.error('stories@: could not read mailbox', connection.email, err)
    }
  }
  return total
}
