// The organization's live feed, as the AI budget writes to it. The feed itself (OrgNotification, notifyOrg) is being built
// separately; when it lands, it registers itself here once at module load:
//   setOrgFeedSink((institutionId, n) => notifyOrg(institutionId, n))
// Until then the budget notices go by email and PostHog only, and this is a no-op.

export type OrgFeedPriority = 'info' | 'action'

export interface OrgFeedNotice {
  kind: 'ai_budget_80' | 'ai_budget_100' | 'ai_downshifted' | 'ai_overage_block' | 'ai_budget_paused'
  title: string
  body: string
  /** 'action' for 100% and later. */
  priority: OrgFeedPriority
  /** The page the notice opens. */
  href: string
  data?: Record<string, unknown>
}

type Sink = (institutionId: string, n: OrgFeedNotice) => Promise<unknown>

let sink: Sink | null = null

export function setOrgFeedSink(fn: Sink | null): void {
  sink = fn
}

/** Write a notice to the organization's feed, if the feed is wired. Best effort: never throws. */
export async function postToOrgFeed(institutionId: string, n: OrgFeedNotice): Promise<void> {
  if (!sink) return
  try {
    await sink(institutionId, n)
  } catch (error) {
    console.error('Org feed notice failed:', error)
  }
}
