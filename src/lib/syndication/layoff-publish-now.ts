import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import { forgetAnnouncements } from '@/lib/warn/company-announcements'
import { ANNOUNCEMENTS_TAG, LAYOFF_TRACKER_TAG, TOPIC_NOTICES_TAG } from '@/lib/warn/layoff-cache-tags'
import { forgetLayoffNotices } from '@/lib/warn/layoff-pages'
import { runLayoffIndexNow } from './indexnow-layoffs'

/**
 * Clears every cached copy of the layoff record (the shared data cache keeps it six hours and survives a deploy), so the pages, the
 * tracker and the feed read it again. A dismissal needs this as much as a filing: without it a layoff taken down stays up for hours
 * (EiDLexit, 2026-12-10).
 */
export function refreshLayoffRecord(): void {
  forgetLayoffNotices()
  forgetAnnouncements()
  revalidateTag('shared-load:public-notices-v2', { expire: 0 })
  revalidateTag(ANNOUNCEMENTS_TAG, { expire: 0 })
  revalidateTag(TOPIC_NOTICES_TAG, { expire: 0 })
  revalidateTag(LAYOFF_TRACKER_TAG, { expire: 0 })
  revalidatePath('/layoffs')
  revalidatePath('/feeds/layoffs')
}

/**
 * Puts the layoffs just filed in front of readers and search engines now, not at the next hourly run: forgets the cached copies of
 * the record (the pages keep them for an hour), refreshes the hub, the feed and the changed company and state pages, tells WebSub
 * hubs which feeds changed, and sends the changed pages to IndexNow. Safe to call when nothing changed: it sends only pages whose
 * record moved since they were last announced. Never throws, since a layoff must stay filed whether or not this works.
 */
export async function publishLayoffsNow(): Promise<string> {
  try {
    refreshLayoffRecord()
    const r = await runLayoffIndexNow()
    return `${r.due} pages due, ${r.sent} sent to IndexNow${r.stoppedEarly ? `, stopped: ${r.stoppedEarly}` : ''}`
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('Publishing layoffs now failed', message)
    return `failed: ${message.slice(0, 200)}`
  }
}
