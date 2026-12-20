import 'server-only'
import { prisma } from '@/lib/prisma'
import { getAnthropicClient } from '@/lib/anthropic'
import { getMessageHtml, listNewsletterMessages } from '@/lib/google/gmail'
import { getOrCreateCompany } from '@/lib/companies/company-lookup'
import { isLinkableCompanyName } from '@/lib/companies/posting-company'
import { discoverAtsBoards } from '@/lib/market/ats-discovery'
import { sourceFromUrl } from '@/lib/news/kind'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { newsSignalFromEvent } from '@/lib/likely-openings/news-signal'
import { EVENT_LABELS, extractNewsletterEvents, newsletterText } from './newsletter-events'
import { articleDateFromUrl, readRumorOrDenial } from '@/lib/warn/news-vetting'

export interface NewsletterSweepResult {
  emails: number
  events: number
  layoffMentions: number
  openings: number
  boardsFound: number
  failed: number
}

/** "techcrunch.com" and "TechCrunch" are one publisher, so a story is not counted as two sources. */
function publisherName(url: string): string {
  return sourceFromUrl(url).replace(/^www\./, '').replace(/\.(com|org|net|io|co|news)$/i, '') || 'newsletter'
}

/**
 * Reads the unread newsletters matching NEWSLETTER_SENDER_QUERY (a Gmail
 * search, e.g. "from:(newsletter@example.com)") and files what job seekers
 * could act on:
 * - every event lands in Market Pulse as a lead (source "newsletter"), like a
 *   topic-search result, for a person to decide on;
 * - a layoff with a story link is also a layoff-news mention, so it counts as
 *   a report in the daily layoff check (two publishers add it to the tracker);
 * - an executive change at a named officer seat (a CFO leaving or being
 *   searched for, a new CEO) becomes a likely-opening signal, the way an SEC
 *   8-K does for public companies — unless a filing already covers that seat;
 * - each company gets a Company row and a look for its public job board.
 * Each email is handled once: it is recorded in NewsletterMessage after it is
 * processed (the connection cannot mark mail read), and a failure leaves it
 * unrecorded so tomorrow tries again. With no query set the sweep does nothing.
 */
export async function sweepNewsletters(accessToken: string): Promise<NewsletterSweepResult> {
  const result: NewsletterSweepResult = { emails: 0, events: 0, layoffMentions: 0, openings: 0, boardsFound: 0, failed: 0 }
  const query = process.env.NEWSLETTER_SENDER_QUERY?.trim()
  if (!query || !process.env.ANTHROPIC_API_KEY) return result

  const client = getAnthropicClient()
  const companyIds = new Set<string>()

  const listed = await listNewsletterMessages(accessToken, query)
  const done = new Set(
    (await prisma.newsletterMessage.findMany({ where: { messageId: { in: listed.map((m) => m.id) } }, select: { messageId: true } }))
      .map((m) => m.messageId)
  )

  for (const message of listed) {
    if (done.has(message.id)) continue
    try {
      const before = result.events
      const html = await getMessageHtml(accessToken, message.id)
      if (html) {
        const parsed = newsletterText(html)
        const events = parsed.text ? await extractNewsletterEvents(client, parsed) : []
        for (const [i, e] of events.entries()) {
          // The story's own link when there is one; otherwise an address that is unique to this event.
          const url = e.url ?? `gmail-message:${message.id}#${i}`
          if (await prisma.researchLibraryItem.findFirst({ where: { url }, select: { id: true } })) continue
          await prisma.researchLibraryItem.create({
            data: {
              url, ingestionSource: 'newsletter', discoveryTopic: EVENT_LABELS[e.kind],
              title: `${e.company}: ${e.summary}`.slice(0, 300), summary: e.summary,
              newsSource: e.url ? publisherName(e.url) : null,
              status: 'new', digestAudiences: [],
            },
          })
          result.events++
          // A rumour or a denial is not a layoff; the story's own date (from its address) beats the day the newsletter arrived.
          if (e.kind === 'layoff' && e.url && !readRumorOrDenial(e.summary)) {
            await prisma.layoffNewsMention.upsert({
              where: { url: e.url }, update: {},
              create: {
                companyKey: normalizeOrgName(e.company), company: e.company, headline: e.summary.slice(0, 300),
                url: e.url, publisher: publisherName(e.url), employees: e.employees, publishedAt: articleDateFromUrl(e.url) ?? new Date(),
              },
            })
            result.layoffMentions++
          }
          if (e.kind === 'exec_change') {
            const row = newsSignalFromEvent(e)
            if (row) {
              // An SEC filing for the same seat in the last month already says it.
              const covered = await prisma.likelyOpening.findFirst({
                where: {
                  companyNameNormalized: row.companyNameNormalized, signalType: row.signalType, roles: { hasSome: row.roles },
                  filingDate: { gte: new Date(Date.now() - 30 * 86_400_000) },
                },
                select: { id: true },
              })
              if (!covered) {
                const res = await prisma.likelyOpening.createMany({ data: [row], skipDuplicates: true })
                result.openings += res.count
              }
            }
          }
          if (isLinkableCompanyName(e.company)) companyIds.add((await getOrCreateCompany(e.company)).id)
        }
      }
      await prisma.newsletterMessage.createMany({ data: [{ messageId: message.id, events: result.events - before }], skipDuplicates: true })
      result.emails++
    } catch (err) {
      result.failed++
      console.error('Failed to process newsletter:', message.id, err)
    }
  }

  const boards = await discoverAtsBoards([...companyIds])
  result.boardsFound = boards.found.length
  return result
}
