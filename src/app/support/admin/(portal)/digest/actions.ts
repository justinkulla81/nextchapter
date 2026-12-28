'use server'

import { revalidatePath } from 'next/cache'
import type { DigestAudience } from '@prisma/client'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { prisma } from '@/lib/prisma'
import { fetchArticle } from '@/lib/research/fetch-article'
import { classifyResearchItem } from '@/lib/research/classify'
import { sendProductPositioningFlagEmail } from '@/lib/email/send-product-positioning-flag'
import { fetchNewsMetadata, isReadyToPublish } from '@/lib/news/metadata'
import { embedsItself, safeImageUrl } from '@/lib/news/kind'
import { cleanNewsTags } from '@/lib/news/tags'
import { newsSlug } from '@/lib/news/slug'
import { runNewsDiscovery } from '@/lib/news/discover'
import { getAllGoogleConnections } from '@/lib/google/connection'
import { NEWS_ADDRESS, sweepNewsInboxAllMailboxes } from '@/lib/research/news-inbox'
import { sweepAdviceInboxAllMailboxes } from '@/lib/advice/advice-inbox'
import { ADVICE_ADDRESS } from '@/lib/advice/advice-text'

export async function markResearchItemStatus(id: string, status: 'reviewed' | 'actioned' | 'dismissed') {
  const admin = await requireAdmin()
  await prisma.researchLibraryItem.update({ where: { id }, data: { status } })
  captureServerEvent(admin?.email ?? 'admin', 'research_item_status_updated', { itemId: id, status })
  revalidatePath('/support/admin/digest')
}

// Replaces the whole set at once — the admin UI submits every checked
// audience together, not one toggle per audience, since "which audiences"
// is a single decision made per article, not N independent ones.
export async function setDigestAudiences(id: string, audiences: DigestAudience[]) {
  const admin = await requireAdmin()
  await prisma.researchLibraryItem.update({ where: { id }, data: { digestAudiences: audiences } })
  captureServerEvent(admin?.email ?? 'admin', 'research_item_digest_audiences_updated', { itemId: id, audiences })
  revalidatePath('/support/admin/digest')
}

export async function removeFromDigestQueue(id: string) {
  const admin = await requireAdmin()
  await prisma.researchLibraryItem.update({ where: { id }, data: { digestAudiences: [] } })
  captureServerEvent(admin?.email ?? 'admin', 'research_item_digest_audiences_updated', { itemId: id, audiences: [] })
  revalidatePath('/support/admin/digest')
}

export async function flagProductPositioning(id: string) {
  const admin = await requireAdmin()
  const item = await prisma.researchLibraryItem.findUniqueOrThrow({ where: { id } })
  await sendProductPositioningFlagEmail({
    title: item.title,
    url: item.url,
    summary: item.summary,
    suggestedAction: item.suggestedAction,
  })
  captureServerEvent(admin?.email ?? 'admin', 'research_item_positioning_flagged', { itemId: id })
  revalidatePath('/support/admin/digest')
}

export async function disconnectGoogleInbox() {
  const admin = await requireAdmin()
  await prisma.googleInboxConnection.deleteMany({})
  captureServerEvent(admin?.email ?? 'admin', 'google_inbox_disconnected')
  revalidatePath('/support/admin/digest')
}

// ── Homepage News ────────────────────────────────────────────────────────────

// The public pages are cached; anything that changes what they show clears
// all three places it appears.
function revalidateNews() {
  revalidatePath('/support/admin/digest')
  revalidatePath('/')
  revalidatePath('/news')
  revalidatePath('/news/[slug]', 'page')
}

export interface NewsFormState {
  error?: string
  message?: string
  /** Set when something just went live: what to offer for the LinkedIn page. */
  share?: { itemId: string; url: string; caption: string }
}

const AUDIENCE_LABEL: Record<DigestAudience, string> = {
  CANDIDATE: 'candidates', COACH: 'coaches', RECRUITER: 'recruiters', EMPLOYER: 'employers',
}
const AUDIENCES = Object.keys(AUDIENCE_LABEL) as DigestAudience[]

/**
 * The one way a link is added by hand: into Market Pulse, and from there to
 * the homepage, the Tuesday email digest, both, or neither.
 *
 * Each destination is a choice on the form, not a default. A link sent to
 * the homepage is published at once when the page shares a headline (or the
 * post embeds itself), and saved as a draft when it doesn't. A link queued
 * for the digest gets the one-or-two-sentence summary the email prints
 * beside it — the only step here that calls the model, and only for
 * articles. A link already in Market Pulse is updated, never duplicated.
 */
export async function addLink(_prev: NewsFormState | undefined, formData: FormData): Promise<NewsFormState> {
  const admin = await requireAdmin()
  const url = String(formData.get('url') ?? '').trim()
  if (!/^https?:\/\//i.test(url)) {
    return { error: 'Enter a full link starting with https://.' }
  }
  const toHomepage = formData.get('homepage') === 'on'
  const audiences = AUDIENCES.filter((a) => formData.getAll('audiences').includes(a))
  const newsTags = cleanNewsTags(formData.getAll('tags'))

  const existing = await prisma.researchLibraryItem.findFirst({
    where: { url }, select: { id: true, newsKind: true, title: true, summary: true, digestAudiences: true },
  })
  if (existing?.newsKind && toHomepage && audiences.length === 0) {
    return { error: 'That link is already in News — edit it in the Homepage News list below.' }
  }

  const meta = await fetchNewsMetadata(url)
  const addToNews = toHomepage && !existing?.newsKind
  const publish = addToNews && isReadyToPublish({ newsKind: meta.kind, newsTitle: meta.title, url })
  const news = addToNews
    ? {
        newsKind: meta.kind, newsTitle: meta.title, newsBlurb: meta.blurb, newsImageUrl: meta.imageUrl,
        newsSource: meta.source, newsTags, newsPublishedAt: publish ? new Date() : null,
        newsArticleDate: meta.publishedAt,
      }
    : {}

  // What the digest email prints after the headline. Written by the model
  // from the article text when it can be read; the publisher's own
  // description when it can't.
  let summary = existing?.summary ?? null
  let classification: Awaited<ReturnType<typeof classifyResearchItem>> | null = null
  if (audiences.length > 0 && !summary && meta.kind === 'article') {
    const fetched = await fetchArticle(url)
    if (fetched.status === 'success' && fetched.text) {
      classification = await classifyResearchItem(url, fetched.title ?? meta.title, fetched.text).catch(() => null)
    }
    summary = classification?.summary ?? meta.blurb
  }
  const research = classification
    ? {
        bucket: classification.bucket, confidenceScore: classification.confidenceScore,
        credibilityTier: classification.credibilityTier, suggestedAction: classification.suggestedAction,
        contradictsLockedDecision: classification.contradictsLockedDecision, personaTag: classification.personaTag,
      }
    : {}

  const item = existing
    ? await prisma.researchLibraryItem.update({
        where: { id: existing.id },
        data: {
          ...news, ...research, summary,
          title: existing.title ?? meta.title,
          digestAudiences: [...new Set([...existing.digestAudiences, ...audiences])],
        },
      })
    : await prisma.researchLibraryItem.create({
        data: {
          url, ingestionSource: 'manual', title: meta.title, status: 'reviewed',
          summary: summary ?? meta.blurb, digestAudiences: audiences, ...news, ...research,
        },
      })

  captureServerEvent(admin?.email ?? 'admin', 'market_pulse_link_added', {
    itemId: item.id, kind: meta.kind, toHomepage, published: publish, audiences, tags: newsTags, summarized: !!classification,
  })
  revalidateNews()

  const parts = [existing ? 'Already in Market Pulse — updated.' : 'Added to Market Pulse.']
  if (addToNews) {
    parts.push(publish ? 'Live on the homepage.' : 'Saved as a homepage draft — the page would not share a headline. Add one in the list below, then publish.')
  }
  if (audiences.length > 0) {
    parts.push(
      item.title
        ? `Queued for the Tuesday email to ${audiences.map((a) => AUDIENCE_LABEL[a]).join(', ')}.`
        : 'Queued for the Tuesday email, but it has no headline yet, so it will not be sent until you add one.',
    )
  }
  return {
    message: parts.join(' '),
    ...(publish ? { share: { itemId: item.id, url, caption: [meta.title, url].filter(Boolean).join('\n\n') } } : {}),
  }
}

/** The same, for a row already sitting in the Market Pulse table. */
export async function addExistingItemToNews(id: string) {
  const admin = await requireAdmin()
  const item = await prisma.researchLibraryItem.findUniqueOrThrow({
    where: { id },
    select: { url: true, newsKind: true, title: true, summary: true, ingestionSource: true, newsSource: true },
  })
  if (item.newsKind) return
  const meta = await fetchNewsMetadata(item.url)
  // A link the topic search found already carries the publisher's own
  // headline and snippet, which covers a publisher that blocks the fetch.
  // Only for those rows: on every other row `summary` is our internal note.
  const found = item.ingestionSource === 'discovery' || item.ingestionSource === 'newsletter'
  const news = {
    newsKind: meta.kind,
    newsTitle: meta.title ?? item.title,
    newsBlurb: meta.blurb ?? (found ? item.summary?.slice(0, 280) ?? null : null),
    newsImageUrl: meta.imageUrl,
    newsSource: (found ? item.newsSource : null) ?? meta.source,
    newsArticleDate: meta.publishedAt,
  }
  // A draft, not live: this row came from an alert, and nobody has looked at
  // how it will read in public yet.
  await prisma.researchLibraryItem.update({ where: { id }, data: news })
  captureServerEvent(admin?.email ?? 'admin', 'news_item_added', { itemId: id, kind: meta.kind, published: false })
  revalidateNews()
}

export async function updateNewsItem(_prev: NewsFormState | undefined, formData: FormData): Promise<NewsFormState> {
  const admin = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const text = (name: string) => String(formData.get(name) ?? '').replace(/\s+/g, ' ').trim() || null
  const rawImage = text('imageUrl')
  const imageUrl = safeImageUrl(rawImage)
  if (rawImage && !imageUrl) return { error: 'The picture link has to start with https://.' }

  const current = await prisma.researchLibraryItem.findUnique({
    where: { id }, select: { url: true, newsKind: true, newsPublishedAt: true, newsSlug: true, newsTitle: true, newsSource: true },
  })
  if (!current?.newsKind) return { error: 'That item is no longer in News.' }
  const newsTags = cleanNewsTags(formData.getAll('tags'))
  // "YYYY-MM-DD" from the date field, kept at midday Eastern so the day
  // shown never slips across a time zone. Blank clears it (the go-live date
  // is used instead).
  const rawDate = String(formData.get('articleDate') ?? '').trim()
  if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return { error: 'Enter the published date as a full date.' }
  const newsArticleDate = rawDate ? new Date(`${rawDate}T16:00:00Z`) : null
  if (newsArticleDate && newsArticleDate.getTime() > Date.now() + 2 * 86_400_000) return { error: 'The published date can’t be in the future.' }
  // Our take keeps its paragraphs, unlike the single-line fields.
  const take = String(formData.get('take') ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000) || null
  // The page address is fixed the first time a take is saved, and kept after
  // that — through headline edits, and even if the take is later removed —
  // so a link someone has already shared never breaks or moves.
  const slugData = take && !current.newsSlug
    ? { newsSlug: newsSlug(text('title') ?? current.newsTitle, `${current.newsKind} ${text('source') ?? current.newsSource ?? ''}`, id) }
    : {}
  // A post has no headline. Its caption and picture are optional: with
  // either, the card is laid out like every other; with neither, the post is
  // shown through its host's own embed.
  if (current.newsKind === 'instagram' || current.newsKind === 'linkedin') {
    await prisma.researchLibraryItem.update({
      where: { id },
      data: { newsBlurb: text('blurb'), newsImageUrl: imageUrl, newsSource: text('source'), newsTags, newsTake: take, newsArticleDate, ...slugData },
    })
  } else {
    const title = text('title')
    if (current.newsPublishedAt && !embedsItself(current.newsKind, current.url) && !title) {
      return { error: 'A live item needs a headline. Add one, or unpublish it first.' }
    }
    await prisma.researchLibraryItem.update({
      where: { id },
      data: { newsTitle: title, newsBlurb: text('blurb'), newsImageUrl: imageUrl, newsSource: text('source'), newsTags, newsTake: take, newsArticleDate, ...slugData },
    })
  }
  captureServerEvent(admin?.email ?? 'admin', 'news_item_updated', { itemId: id })
  revalidateNews()
  return { message: 'Saved.' }
}

export async function setNewsPublished(id: string, publish: boolean) {
  const admin = await requireAdmin()
  const item = await prisma.researchLibraryItem.findUniqueOrThrow({
    where: { id }, select: { url: true, newsKind: true, newsTitle: true },
  })
  // The button is not offered for an item that isn't ready; this is the
  // same rule held on the server.
  if (publish && !isReadyToPublish(item)) return
  await prisma.researchLibraryItem.update({ where: { id }, data: { newsPublishedAt: publish ? new Date() : null } })
  captureServerEvent(admin?.email ?? 'admin', publish ? 'news_item_published' : 'news_item_unpublished', { itemId: id, kind: item.newsKind })
  revalidateNews()
}

/** The daily topic search, on demand — same run the cron does. */
export async function runNewsDiscoveryNow(_prev: NewsFormState | undefined): Promise<NewsFormState> {
  const admin = await requireAdmin()
  const result = await runNewsDiscovery()
  captureServerEvent(admin?.email ?? 'admin', 'news_discovery_run', { trigger: 'manual', created: result.created, failed: result.failed.length })
  revalidatePath('/support/admin/digest')
  const failed = result.failed.length > 0 ? ` The search did not answer for: ${result.failed.join(', ')}.` : ''
  return {
    message: (result.created > 0
      ? `Found ${result.created} new ${result.created === 1 ? 'article' : 'articles'} — they are in the table below.`
      : 'Nothing new since the last search.') + failed,
  }
}

/**
 * What was sent to news@, read now instead of at tomorrow's sweep. Only that
 * pass runs: the full research-inbox sweep emails people (PR alerts), so it is
 * schedule-only; this one files rows and sends only the receipt back to the
 * owner for each email (once per email, lib/inbox/receipts).
 */
export async function checkNewsInboxNow(_prev: NewsFormState | undefined): Promise<NewsFormState> {
  const admin = await requireAdmin()
  if ((await getAllGoogleConnections()).length === 0) return { message: 'The company Gmail is not connected, so nothing could be read.' }
  let result
  try {
    result = await sweepNewsInboxAllMailboxes()
  } catch (error) {
    console.error('News inbox check failed:', error)
    return { message: `Could not read ${NEWS_ADDRESS}. Try again in a minute.` }
  }
  captureServerEvent(admin?.email ?? 'admin', 'news_inbox_sweep_run', { trigger: 'manual', ...result })
  revalidateNews()
  revalidatePath('/support/admin/digest')
  if (result.emails === 0) return { message: `No new email at ${NEWS_ADDRESS} since the last check.` }
  const where = [
    `${result.forReport} for the report`,
    `${result.forWebsite} for website News (${result.published} published automatically, ${result.forWebsite - result.published} waiting for you)`,
    `${result.forWeekly} for the weekly email`,
    `${result.political} kept out as political`,
    ...(result.newsletters ? [`${result.newsletters} newsletter${result.newsletters === 1 ? '' : 's'} to send as single stories`] : []),
    `${result.notRelevant} not used`,
  ]
  return {
    message: `Read ${result.emails} ${result.emails === 1 ? 'email' : 'emails'}, filed ${result.articles} ${result.articles === 1 ? 'article' : 'articles'}: ${where.join(', ')}.${result.failed ? ` ${result.failed} could not be processed.` : ''} They are in the table below.`,
  }
}

/** What was sent to advice@, read now instead of at the next five-minute run. Files tips and sends only the owner's receipt. */
export async function checkAdviceInboxNow(_prev: NewsFormState | undefined): Promise<NewsFormState> {
  const admin = await requireAdmin()
  if ((await getAllGoogleConnections()).length === 0) return { message: 'The company Gmail is not connected, so nothing could be read.' }
  let result
  try {
    result = await sweepAdviceInboxAllMailboxes()
  } catch (error) {
    console.error('Advice inbox check failed:', error)
    return { message: `Could not read ${ADVICE_ADDRESS}. Try again in a minute.` }
  }
  captureServerEvent(admin?.email ?? 'admin', 'advice_inbox_sweep_run', { trigger: 'manual', ...result })
  revalidatePath('/support/admin/digest')
  if (result.emails === 0) return { message: `No new email at ${ADVICE_ADDRESS} since the last check.` }
  return {
    message: `Read ${result.emails} ${result.emails === 1 ? 'email' : 'emails'}: ${result.tips} ${result.tips === 1 ? 'tip' : 'tips'} pulled out, ${result.queued} queued for candidates, ${result.needsReview} waiting for your OK.${result.failed ? ` ${result.failed} could not be read.` : ''}`,
  }
}

/** Puts a research@ note on the monthly employment report's reading list, or takes it off. */
export async function setResearchNoteForReport(id: string, forReport: boolean) {
  const admin = await requireAdmin()
  await prisma.researchLibraryItem.update({ where: { id }, data: { forReport } })
  captureServerEvent(admin?.email ?? 'admin', 'research_note_report_changed', { itemId: id, forReport })
  revalidatePath('/support/admin/digest')
}

/** Approves a flagged tip (status reviewed lets it go out) or dismisses one, so it never goes out. */
export async function setAdviceTipStatus(id: string, status: 'reviewed' | 'dismissed') {
  const admin = await requireAdmin()
  await prisma.researchLibraryItem.update({ where: { id }, data: { status } })
  captureServerEvent(admin?.email ?? 'admin', status === 'reviewed' ? 'advice_tip_approved' : 'advice_tip_dismissed', { itemId: id })
  revalidatePath('/support/admin/digest')
}

/** Rewrites a tip's headline and text. Saving is approving: the owner has read it. */
export async function updateAdviceTip(_prev: NewsFormState | undefined, formData: FormData): Promise<NewsFormState> {
  const admin = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const headline = String(formData.get('headline') ?? '').replace(/\s+/g, ' ').trim()
  const tip = String(formData.get('tip') ?? '').trim()
  if (!id) return { message: 'This tip could not be found. Reload the page.' }
  if (!headline || !tip) return { message: 'A tip needs both a headline and the tip itself.' }
  await prisma.researchLibraryItem.update({ where: { id }, data: { title: headline.slice(0, 200), summary: tip.slice(0, 1500), status: 'reviewed' } })
  captureServerEvent(admin?.email ?? 'admin', 'advice_tip_edited', { itemId: id })
  revalidatePath('/support/admin/digest')
  return { message: 'Saved. It goes out in its turn on a Tuesday.' }
}
