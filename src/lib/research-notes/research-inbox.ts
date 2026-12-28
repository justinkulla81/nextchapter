import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { getAllGoogleConnections, getValidAccessTokenFor } from '@/lib/google/connection'
import { getMessageHeaders, getMessageWithImages, listMessagesForSearch, type GmailImage } from '@/lib/google/gmail'
import { LIST_EMAILS, nextToHandle, ownerMailQuery } from '@/lib/inbox/address-query'
import { sendReceiptOnce } from '@/lib/inbox/receipts'
import { findGatedLink, findScreenshotArticles } from '@/lib/inbox/gated-article'
import { fetchArticle } from '@/lib/research/fetch-article'
import { pdfText } from '@/lib/research/pdf-text'
import { extractNewsLinks } from '@/lib/research/news-inbox-text'
import { newsInboxSenders } from '@/lib/research/news-inbox'
import { unwrapFeedLink } from '@/lib/news/discover'
import { extractResearchNotes, type ExtractedNote } from './extract-notes'
import {
  RESEARCH_ADDRESS,
  RESEARCH_TOPIC_PREFIX,
  countsForReport,
  noteBody,
  noteUrl,
  parsePublished,
  researchReceiptText,
  researchTopic,
  type ResearchReceiptItem,
} from './research-text'

// research@launchyournextchapter.com (owner request, 2026-12-24): job, market and AI information we want to remember that is
// not news (news@) or candidate advice (advice@). Like those it is an alias on a connected Google mailbox, found by a Gmail
// search (read-only). Each link, PDF or note becomes one ResearchLibraryItem row (discoveryTopic "Sent to research@ · jobs|
// market|ai") with digestAudiences [] and no newsKind, so it is never published or emailed. Only an academic, current and
// worthy one is marked forReport, which `npm run report:articles` lists. Whatever cannot be read is still filed, flagged.
//
// Reads per run (every 5 minutes): one Gmail search per mailbox and a NewsletterMessage lookup of at most 50 ids when it finds
// mail. Well under 1 MB a day. The AI runs once per email, never on a retry loop.

const LOOKBACK = '3d'
const MAX_EMAILS = 10
const MAX_LINKS = 3
const MAX_PDFS = 3
/** This many links is a forwarded newsletter: its own text is the material, not three links picked at random. */
const NEWSLETTER_MIN_LINKS = 8
/** Enough for a paper's abstract, introduction and main results. */
const SOURCE_CHARS = 40_000
/** What the row keeps of the source, to search and re-read later. */
const STORED_CHARS = 20_000
const FETCH_MS = 15_000
const TIME_BUDGET_MS = 60_000

export interface ResearchInboxResult {
  emails: number
  notes: number
  forReport: number
  needsReview: number
  failed: number
  receipts: number
}
const emptyResult = (): ResearchInboxResult => ({ emails: 0, notes: 0, forReport: 0, needsReview: 0, failed: 0, receipts: 0 })

const claimKey = (rfc: string | null, id: string) => `research-inbox:${(rfc ?? `gmail:${id}`).slice(0, 300)}`
const seenKey = (id: string) => `research-seen:${id}`

interface Source { url: string | null; label: string; title: string | null; text: string | null }

/** `images`: the email's screenshots, when this is its only link. A gated page is looked up (lib/inbox/gated-article). */
async function readLink(url: string, images: GmailImage[]): Promise<Source> {
  const r = await Promise.race([
    fetchArticle(url, { maxChars: SOURCE_CHARS, timeoutMs: FETCH_MS }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), FETCH_MS + 5_000)),
  ])
  if (r?.status === 'success' && r.text) return { url, label: url, title: r.title, text: r.text }
  const found = await findGatedLink(url, r?.title ?? null, 'research', images)
  return { url, label: url, title: found?.title ?? r?.title ?? null, text: found?.text ?? null }
}

/** Reads one mailbox's new research@ mail from the owner and files it. */
export async function sweepResearchInbox(accessToken: string): Promise<ResearchInboxResult> {
  const result = emptyResult()
  if (!process.env.ANTHROPIC_API_KEY) return result
  const listed = await listMessagesForSearch(accessToken, ownerMailQuery(RESEARCH_ADDRESS, newsInboxSenders(), LOOKBACK), LIST_EMAILS)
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

    const content = await getMessageWithImages(accessToken, m.id, { maxPdfs: MAX_PDFS }).catch(() => null)
    if (!content || content.failed) {
      // Nothing was read or filed: give the claim back so the next run tries again.
      console.error('research@: could not read email', m.id)
      await prisma.newsletterMessage.deleteMany({ where: { messageId: key } }).catch(() => {})
      result.failed++
      continue
    }
    const items: ResearchReceiptItem[] = []
    let failed = false
    try {
      await fileEmail(m.id, headers.subject, content, result, items)
    } catch (err) {
      // The claim is kept: a retry would run the AI again every 5 minutes and save twice. The receipt says to resend it.
      console.error('research@: could not file email', m.id, err)
      failed = true
      result.failed++
    }
    result.emails++
    const sent = await sendReceiptOnce({ message: headers, address: 'research', text: researchReceiptText(items, failed), extra: { notes: items.length, failed } })
    if (sent === 'sent') result.receipts++
    await markSeen(m.id)
  }
  return result
}

async function fileEmail(
  messageId: string,
  subject: string | null,
  content: Awaited<ReturnType<typeof getMessageWithImages>>,
  result: ResearchInboxResult,
  items: ResearchReceiptItem[],
): Promise<void> {
  const text = content.body ?? ''
  const allLinks = extractNewsLinks(text, unwrapFeedLink)
  const links = allLinks.length >= NEWSLETTER_MIN_LINKS ? [] : allLinks.slice(0, MAX_LINKS)

  const known = new Map(
    links.length
      ? (await prisma.researchLibraryItem.findMany({ where: { url: { in: links.map((l) => noteUrl(messageId, 0, l)) } }, select: { url: true, title: true }, take: 10 })).map((r) => [r.url, r.title])
      : [],
  )
  const fresh: string[] = []
  for (const link of links) {
    const stored = noteUrl(messageId, 0, link)
    if (known.has(stored)) items.push({ title: known.get(stored) ?? link, body: null, subject: null, forReport: false, problem: null, alreadyFiled: true })
    else fresh.push(link)
  }

  // A screenshot of an article with no link: the article is found, so the note cites its page and not just the picture.
  const shots = links.length || content.pdfs.length ? [] : await findScreenshotArticles(content.images, 'research').catch(() => [])
  const sources: Source[] = [
    ...(await Promise.all(fresh.map((url) => readLink(url, links.length === 1 ? content.images : [])))),
    ...shots.map((a) => ({ url: a.url, label: a.url ?? a.publisher ?? 'screenshot', title: a.title, text: a.text })),
    ...(await Promise.all(
      content.pdfs.map(async (p) => ({ url: null, label: p.filename, title: null, text: await pdfText(p.bytes, SOURCE_CHARS).catch(() => null) })),
    )),
  ]
  const readable = sources.filter((s): s is Source & { text: string } => !!s.text)

  let notes: ExtractedNote[] = []
  let aiFailed = false
  const hasOwnMaterial = content.images.length > 0 || text.replace(/https?:\/\/\S+/g, '').trim().length >= 40
  if (readable.length || hasOwnMaterial) {
    try {
      notes = await extractResearchNotes({ subject, text, images: content.images, sources: readable })
    } catch (err) {
      // The AI step runs once per email: a failure files the raw material for the owner instead of retrying every 5 minutes.
      console.error('research@: extraction failed', messageId, err)
      aiFailed = true
      result.failed++
    }
  }

  let n = 0
  const save = async (source: Source | null, note: ExtractedNote | null, problem: string | null) => {
    const published = parsePublished(note?.published)
    const forReport = !!note && note.credible && note.confidenceScore >= 0.6 && countsForReport({ ...note, published })
    const needsReview = !!problem || (note?.confidenceScore ?? 0) < 0.6
    const title = note?.title.trim() || source?.title || source?.label || subject?.trim() || 'Email to research@'
    const body = note ? noteBody(note.summary, note.facts) : null
    const ownNote = text.replace(/\s+/g, ' ').trim().slice(0, 1_000)
    const row = await prisma.researchLibraryItem.create({
      data: {
        url: noteUrl(messageId, n++, source?.url ?? null),
        ingestionSource: 'inbox',
        discoveryTopic: note ? researchTopic(note.subject) : RESEARCH_TOPIC_PREFIX,
        digestAudiences: [],
        status: 'new',
        title,
        summary: body,
        fetchedContent: (source ? source.text : text)?.slice(0, STORED_CHARS) || null,
        fetchFailed: !!source && !source.text,
        confidenceScore: note?.confidenceScore ?? null,
        credibilityTier: note ? (note.credible ? 'recognized' : 'unknown') : null,
        needsReview,
        forReport,
        // Publisher and date only describe the source here: a row is in public News only when newsKind is set.
        newsSource: note?.publisher.trim() || null,
        newsArticleDate: published,
        suggestedAction: `Sent to research@. ${problem ?? note?.reason ?? ''}${problem && ownNote ? `\nYour email: ${ownNote}` : ''}`.trim(),
      },
      select: { id: true },
    })
    result.notes++
    if (forReport) result.forReport++
    if (needsReview) result.needsReview++
    items.push({ title, body, subject: note?.subject ?? null, forReport, problem })
    captureServerEvent('cron', 'research_note_filed', { itemId: row.id, subject: note?.subject ?? null, sourceKind: note?.sourceKind ?? null, forReport, needsReview, gmailMessageId: messageId })
  }

  const skipped = 'The AI could not summarize this one, so it is saved as sent.'
  for (const source of sources) {
    if (!source.text) {
      await save(source, null, source.url
        ? 'The page could not be read (paywall or blocked) and no public description of it was found, so only the link is saved. Send the PDF or a screenshot to save what it says.'
        : 'The PDF has no readable text (it may be a scan), so only its name is saved. Send screenshots to save what it says.')
      continue
    }
    const note = notes.find((x) => x.sourceIndex === readable.indexOf(source as Source & { text: string })) ?? null
    await save(source, note, note ? null : skipped)
  }
  const own = notes.find((x) => x.sourceIndex === -1)
  if (own) await save(null, own, null)
  else if (hasOwnMaterial && !links.length && !sources.length) await save(null, null, aiFailed ? skipped : 'Nothing about jobs, the market or AI was found in it, so it is saved as sent.')
}

/** research@ is an alias on the company mailbox and the owner's Sent folder holds a copy too, so every mailbox is read. */
export async function sweepResearchInboxAllMailboxes(): Promise<ResearchInboxResult & { mailboxes: number }> {
  const total = { ...emptyResult(), mailboxes: 0 }
  for (const connection of await getAllGoogleConnections()) {
    try {
      const r = await sweepResearchInbox(await getValidAccessTokenFor(connection))
      total.mailboxes++
      for (const k of Object.keys(r) as (keyof ResearchInboxResult)[]) total[k] += r[k]
    } catch (err) {
      total.failed++
      console.error('research@: could not read mailbox', connection.email, err)
    }
  }
  return total
}
