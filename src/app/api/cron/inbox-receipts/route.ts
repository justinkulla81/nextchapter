import { NextResponse } from 'next/server'
import { withCronRun } from '@/lib/cron/run'
import { captureServerEvent } from '@/lib/posthog/server'
import { newsInboxSenders, sweepNewsInboxAllMailboxes } from '@/lib/research/news-inbox'
import { sendLayoffReceipts } from '@/lib/inbox/receipts'
import { sweepAdviceInboxAllMailboxes } from '@/lib/advice/advice-inbox'
import { sweepResearchInboxAllMailboxes } from '@/lib/research-notes/research-inbox'
import { sweepStoriesInboxAllMailboxes } from '@/lib/stories/stories-inbox'

export const maxDuration = 300

// Every 5 minutes (in bundle-every-5): what the owner emails to news@ is filed and a receipt goes back saying where each
// article went; what they email to layoffs@ gets a receipt saying it arrived and how it is used (owner request, 2026-11-20).
// Reads: two Gmail searches per mailbox, and a NewsletterMessage lookup of at most 10 ids per mailbox when a search finds
// mail. Well under 1 MB a day of database reads. The AI routing runs only for an email not filed before.
// advice@ (2026-12-19): the same, for job-search tips; one Gmail search per mailbox, the AI once per new email.
// research@ (2026-12-24): the same, for job, market and AI information we want to remember; never published or emailed.
// stories@ (2026-12-24): the same, for people's own accounts of a layoff or search; kept without names, never published by the app.
export const GET = withCronRun('inbox-receipts', async () => {
  let news = null
  try {
    news = await sweepNewsInboxAllMailboxes()
    if (news.emails > 0) captureServerEvent('cron', 'news_inbox_sweep_run', { trigger: 'cron-5m', ...news })
  } catch (e) {
    console.error('Inbox receipts: news@ pass failed:', e)
  }
  const layoffs = await sendLayoffReceipts(newsInboxSenders())
  let advice = null
  try {
    advice = await sweepAdviceInboxAllMailboxes()
    if (advice.emails > 0) captureServerEvent('cron', 'advice_inbox_sweep_run', { trigger: 'cron-5m', ...advice })
  } catch (e) {
    console.error('Inbox receipts: advice@ pass failed:', e)
  }
  let research = null
  try {
    research = await sweepResearchInboxAllMailboxes()
    if (research.emails > 0) captureServerEvent('cron', 'research_inbox_sweep_run', { trigger: 'cron-5m', ...research })
  } catch (e) {
    console.error('Inbox receipts: research@ pass failed:', e)
  }
  let stories = null
  try {
    stories = await sweepStoriesInboxAllMailboxes()
    if (stories.emails > 0) captureServerEvent('cron', 'stories_inbox_sweep_run', { trigger: 'cron-5m', ...stories })
  } catch (e) {
    console.error('Inbox receipts: stories@ pass failed:', e)
  }
  return NextResponse.json({ news, layoffs, advice, research, stories })
})
