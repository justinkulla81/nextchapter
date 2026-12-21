// Unused since 2026-12-21 (owner decision): AI budget notices no longer go to the organization's feed
// (src/lib/ai-spend/org-pool-notify.ts emails NextChapter's admins instead). Safe to delete with its test.
// The organization's live feed, as the AI budget writes to it (OrgNotification through notifyAiBudget in
// src/lib/notifications/org-feed-sources.ts). The sink loads lazily on first use, so it works on any serverless instance without
// a registration at module load; setOrgFeedSink replaces it (tests). The feed links every budget notice to Admin › Budget and
// usage (AI_BUDGET_HREF), so `href` here is informational.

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

/** The feed's own writer, imported on first use (a dynamic import keeps the feed's reads out of this module's graph). */
async function defaultSink(): Promise<Sink> {
  const { notifyAiBudget } = await import('@/lib/notifications/org-feed-sources')
  // The budget's month ("2026-12") is the feed's period: one notice per kind per month.
  return (institutionId, n) => {
    const month = typeof n.data?.month === 'string' ? n.data.month : undefined
    return notifyAiBudget(institutionId, { kind: n.kind, title: n.title, body: n.body, priority: n.priority, data: n.data ? { ...(month ? { period: month } : {}), ...n.data } : undefined })
  }
}

/** Write a notice to the organization's feed. Best effort: never throws. */
export async function postToOrgFeed(institutionId: string, n: OrgFeedNotice): Promise<void> {
  try {
    const write = sink ?? (await defaultSink())
    await write(institutionId, n)
  } catch (error) {
    console.error('Org feed notice failed:', error)
  }
}
