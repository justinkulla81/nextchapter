import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { getAllGoogleConnections, getValidAccessTokenFor } from '@/lib/google/connection'
import { getMessageHeaders, getMessageWithImages, listMessagesForSearch, type GmailImage } from '@/lib/google/gmail'
import { LIST_EMAILS, nextToHandle, ownerMailQuery } from '@/lib/inbox/address-query'
import { sendReceiptOnce } from '@/lib/inbox/receipts'
import { findGatedLink, findScreenshotArticles } from '@/lib/inbox/gated-article'
import { fetchArticle } from '@/lib/research/fetch-article'
import { extractNewsLinks } from '@/lib/research/news-inbox-text'
import { newsInboxSenders } from '@/lib/research/news-inbox'
import { unwrapFeedLink } from '@/lib/news/discover'
import { extractAdviceTips } from './extract-tips'
import {
  ADVICE_ADDRESS,
  TREND_MAX_AGE_DAYS,
  adviceReceiptText,
  adviceTopic,
  sourceFromNote,
  tipUrl,
  type AdviceReceiptTip,
  type AdviceSource,
} from './advice-text'

// advice@launchyournextchapter.com (owner request, 2026-12-19): the owner emails job-search advice there (LinkedIn screenshots
// of what worked for a job seeker, recruiter emails about the roles in demand, articles on what job seekers are doing). Like
// news@ it is an alias on a connected Google mailbox, so the mail is found by a Gmail search (read-only), not a webhook.
// Each email becomes up to three tips, paraphrased and with nobody's name, filed as ResearchLibraryItem rows (discoveryTopic
// "Sent to advice@ · tip|trend", digestAudiences [] so they never take the news slot). One tip goes out in each Tuesday
// candidate Market Update; a tip the AI flags waits for the owner on the digest admin page. A receipt goes back each time.
//
// Reads per run (every 5 minutes): one Gmail search per mailbox and a NewsletterMessage lookup of at most 50 ids when it finds
// mail; a handful of small rows written per email. Well under 1 MB a day. The AI runs once per email, never on a retry loop.

const LOOKBACK = '3d'
const MAX_EMAILS = 10
const MAX_LINKS = 3
const ARTICLE_WAIT_MS = 15_000
const TIME_BUDGET_MS = 60_000

export interface AdviceInboxResult {
  emails: number
  tips: number
  queued: number
  needsReview: number
  empty: number
  failed: number
  receipts: number
}

const emptyResult = (): AdviceInboxResult => ({ emails: 0, tips: 0, queued: 0, needsReview: 0, empty: 0, failed: 0, receipts: 0 })

/** Tips that may go out to candidates now: from advice@, not sent, not dismissed, approved or never flagged, dated ones still fresh. */
export function sendableTipWhere(now = new Date()): Prisma.ResearchLibraryItemWhereInput {
  const freshSince = new Date(now.getTime() - TREND_MAX_AGE_DAYS * 24 * 60 * 60 * 1000)
  return {
    title: { not: null },
    status: { in: ['new', 'reviewed'] },
    NOT: { sentAudiences: { has: 'CANDIDATE' } },
    AND: [
      { OR: [{ discoveryTopic: adviceTopic('tip') }, { discoveryTopic: adviceTopic('trend'), createdAt: { gte: freshSince } }] },
      { OR: [{ needsReview: false }, { status: 'reviewed' }] },
    ],
  }
}

export interface AdviceTip { id: string; headline: string; tip: string; url: string; source: AdviceSource }

/** The tip for this week's candidate email: the oldest one that may go out. One narrow indexed read a run. */
export async function getAdviceTipForDigest(): Promise<AdviceTip | null> {
  const row = await prisma.researchLibraryItem.findFirst({
    where: sendableTipWhere(),
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, summary: true, url: true, suggestedAction: true },
  })
  if (!row?.title || !row.summary) return null
  return { id: row.id, headline: row.title, tip: row.summary, url: row.url, source: sourceFromNote(row.suggestedAction) }
}

const claimKey = (rfc: string | null, id: string) => `advice-inbox:${(rfc ?? `gmail:${id}`).slice(0, 300)}`
const seenKey = (id: string) => `advice-seen:${id}`

/** The linked articles, or with no link the ones the screenshots show. A gated one is looked up (lib/inbox/gated-article). */
async function readArticles(urls: string[], images: GmailImage[]) {
  if (!urls.length) {
    return (await findScreenshotArticles(images, 'advice').catch(() => [])).map((a) => ({ url: a.url, title: a.title, text: a.text }))
  }
  const read = await Promise.all(
    urls.map((url) =>
      Promise.race([
        fetchArticle(url).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), ARTICLE_WAIT_MS)),
      ]).then(async (r) => {
        if (r?.status === 'success' && r.text) return { url: url as string | null, title: r.title, text: r.text }
        const found = await findGatedLink(url, r?.title ?? null, 'advice', urls.length === 1 ? images : [])
        return found ? { url: url as string | null, title: found.title, text: found.text } : null
      }),
    ),
  )
  return read.filter((a): a is NonNullable<typeof a> => !!a)
}

/** Reads one mailbox's new advice@ mail from the owner and files the tips in it. */
export async function sweepAdviceInbox(accessToken: string): Promise<AdviceInboxResult> {
  const result = emptyResult()
  if (!process.env.ANTHROPIC_API_KEY) return result
  const listed = await listMessagesForSearch(accessToken, ownerMailQuery(ADVICE_ADDRESS, newsInboxSenders(), LOOKBACK), LIST_EMAILS)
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

    let content: Awaited<ReturnType<typeof getMessageWithImages>>
    try {
      content = await getMessageWithImages(accessToken, m.id)
    } catch (err) {
      console.error('advice@: could not read email', m.id, err)
      await prisma.newsletterMessage.deleteMany({ where: { messageId: key } }).catch(() => {})
      result.failed++
      continue
    }
    const text = content.body ?? ''
    const links = extractNewsLinks(text, unwrapFeedLink).slice(0, MAX_LINKS)
    result.emails++

    const receipt = async (tips: AdviceReceiptTip[], summary: string | null) => {
      const ahead = tips.some((t) => t.queued) ? Math.max(0, (await prisma.researchLibraryItem.count({ where: sendableTipWhere() })) - tips.filter((t) => t.queued).length) : 0
      const sent = await sendReceiptOnce({
        message: headers,
        address: 'advice',
        text: adviceReceiptText(tips, { images: content.images.length, links: links.length, ahead, summary }),
        extra: { tips: tips.length, queued: tips.filter((t) => t.queued).length, images: content.images.length },
      })
      if (sent === 'sent') result.receipts++
    }

    if (!content.images.length && !links.length && text.trim().length < 40) {
      result.empty++
      await receipt([], 'It had no screenshot, link or text to read.')
      await markSeen(m.id)
      continue
    }

    const articles = await readArticles(links, content.images)
    const receiptTips: AdviceReceiptTip[] = []
    let summary: string | null = null
    try {
      const extracted = await extractAdviceTips({ subject: headers.subject, text, images: content.images, articles })
      summary = extracted.summary
      for (const [n, t] of extracted.tips.entries()) {
        const articleUrl = t.articleIndex >= 0 ? articles[t.articleIndex]?.url ?? null : null
        const needsReview = !t.readyToSend || t.confidenceScore < 0.6
        const row = await prisma.researchLibraryItem.create({
          data: {
            url: tipUrl(m.id, n, articleUrl),
            ingestionSource: 'inbox',
            discoveryTopic: adviceTopic(t.kind),
            digestAudiences: [],
            status: 'new',
            title: t.headline.trim(),
            summary: t.tip.trim(),
            confidenceScore: t.confidenceScore,
            needsReview,
            // First line is read back by sourceFromNote for the email's "From a recruiter" line.
            suggestedAction: `source: ${t.source}\n${t.reason}`,
          },
          select: { id: true },
        })
        result.tips++
        if (needsReview) result.needsReview++
        else result.queued++
        receiptTips.push({ headline: t.headline, tip: t.tip, source: t.source, kind: t.kind, queued: !needsReview, reason: t.reason })
        captureServerEvent('cron', 'advice_tip_filed', { itemId: row.id, source: t.source, kind: t.kind, queued: !needsReview, gmailMessageId: m.id, images: content.images.length })
      }
      if (!extracted.tips.length) result.empty++
    } catch (err) {
      // The AI step runs once per email: a failure files a row for the owner instead of retrying every five minutes.
      console.error('advice@: tip extraction failed', m.id, err)
      result.failed++
      await prisma.researchLibraryItem.create({
        data: {
          url: `advice:${m.id}:failed`,
          ingestionSource: 'inbox',
          discoveryTopic: adviceTopic('tip'),
          digestAudiences: [],
          title: headers.subject?.trim() || 'Email to advice@',
          needsReview: true,
          status: 'new',
          suggestedAction: 'source: other\nSent to advice@, but the tips could not be read automatically. Write the tip here or dismiss it.',
        },
      })
      summary = 'The tips could not be read automatically, so it is filed for you to write up or dismiss.'
    }
    await prisma.newsletterMessage.updateMany({ where: { messageId: key }, data: { events: receiptTips.length } })
    await receipt(receiptTips, summary)
    await markSeen(m.id)
  }
  return result
}

/** advice@ is an alias on the company mailbox and the owner's Sent folder holds a copy too, so every connected mailbox is read. */
export async function sweepAdviceInboxAllMailboxes(): Promise<AdviceInboxResult & { mailboxes: number }> {
  const total = { ...emptyResult(), mailboxes: 0 }
  for (const connection of await getAllGoogleConnections()) {
    try {
      const r = await sweepAdviceInbox(await getValidAccessTokenFor(connection))
      total.mailboxes++
      for (const k of Object.keys(r) as (keyof AdviceInboxResult)[]) total[k] += r[k]
    } catch (err) {
      total.failed++
      console.error('advice@: could not read mailbox', connection.email, err)
    }
  }
  return total
}
