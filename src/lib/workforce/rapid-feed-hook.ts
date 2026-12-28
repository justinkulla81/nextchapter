// The organization's live feed, for rapid response onboarding (owner brief, 2026-12-21): the first person to join from an
// offer, then 10, 25 and 50 onboarded. Each milestone is one OrgNotification (kind rapid_response, deduped per offer and
// milestone) that opens the offer's onboarding screen, plus a server-side PostHog event.

import 'server-only'
import { captureServerEvent } from '@/lib/posthog/server'

export type RapidFeedEvent =
  | { kind: 'rapid_first_signup'; institutionId: string; rapidResponseId: string; employer: string; count: 1 }
  | { kind: 'rapid_onboarded_milestone'; institutionId: string; rapidResponseId: string; employer: string; count: number }

/** The feed line a milestone becomes. Pure, so the feed and its tests can share it. */
export function rapidFeedText(e: RapidFeedEvent): string {
  return e.kind === 'rapid_first_signup' ? `The first person from the ${e.employer} layoff joined.` : `${e.count} people from the ${e.employer} layoff are onboarded.`
}

/** The feed item for a milestone: one per offer and milestone (the step is the dedupe key's last part). */
export function rapidFeedItem(e: RapidFeedEvent): { responseId: string; step: string; title: string; body: string; href: string } {
  return {
    responseId: e.rapidResponseId,
    step: e.kind === 'rapid_first_signup' ? 'first_signup' : `onboarded_${e.count}`,
    title: rapidFeedText(e),
    body: e.kind === 'rapid_first_signup' ? 'They signed up through your rapid response offer.' : 'See who has started and invite the rest of the list.',
    href: `/employers/layoffs?response=${encodeURIComponent(e.rapidResponseId)}`,
  }
}

/** Never throws: a feed problem must not stop a sign-up. */
export async function notifyRapidFeed(e: RapidFeedEvent): Promise<void> {
  try {
    captureServerEvent(`org:${e.institutionId}`, 'rapid_feed_milestone', { ...e, text: rapidFeedText(e) })
    const { notifyRapidResponse } = await import('@/lib/notifications/org-feed-sources')
    await notifyRapidResponse(e.institutionId, rapidFeedItem(e))
  } catch (err) {
    console.error('[rapid-feed] milestone', err)
  }
}
