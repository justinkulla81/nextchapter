// The organization's live feed, for rapid response onboarding (owner brief, 2026-12-21): the first person to join from an
// offer, then 10, 25 and 50 onboarded. The org feed (OrgNotification and notifyOrg) is being built separately and was not on
// main when this shipped, so this is the typed hook it plugs into: replace the body with a notifyOrg call once it lands.
// Until then each milestone is a server-side PostHog event, so nothing is lost and the feed can be backfilled from it.

import 'server-only'
import { captureServerEvent } from '@/lib/posthog/server'

export type RapidFeedEvent =
  | { kind: 'rapid_first_signup'; institutionId: string; rapidResponseId: string; employer: string; count: 1 }
  | { kind: 'rapid_onboarded_milestone'; institutionId: string; rapidResponseId: string; employer: string; count: number }

/** The feed line a milestone becomes. Pure, so the feed and its tests can share it. */
export function rapidFeedText(e: RapidFeedEvent): string {
  return e.kind === 'rapid_first_signup' ? `The first person from the ${e.employer} layoff joined.` : `${e.count} people from the ${e.employer} layoff are onboarded.`
}

/** Never throws: a feed problem must not stop a sign-up. */
export async function notifyRapidFeed(e: RapidFeedEvent): Promise<void> {
  try {
    captureServerEvent(`org:${e.institutionId}`, 'rapid_feed_milestone', { ...e, text: rapidFeedText(e) })
  } catch (err) {
    console.error('[rapid-feed] milestone', err)
  }
}
