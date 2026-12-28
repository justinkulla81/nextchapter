import 'server-only'

// The organization's live feed, as move verification writes to it: one OrgNotification per event through notifyOrg, loaded lazily
// on first use so it works on any serverless instance (setMoveFeedSink replaces it, for tests). The first confirmed move is one
// item per organization; each employer answer is one item per check-in. Items carry counts and company names only, never a
// person's name.

export type MoveFeedEvent =
  | { kind: 'first_confirmed_move'; checkInId: string; county: string | null }
  | { kind: 'employer_confirmed'; checkInId: string; company: string | null; answer: 'YES' | 'NO' | 'NOT_SURE' }

export interface MoveFeedNotice {
  kind: 'move_first_confirmed' | 'move_employer_answered'
  title: string
  body: string
  priority: 'info' | 'action'
  /** The page the notice opens: Reports › Movers. */
  href: string
  data?: Record<string, unknown>
}

/** What a feed item says for an event. */
export function moveFeedNotice(e: MoveFeedEvent, href: string): MoveFeedNotice {
  if (e.kind === 'first_confirmed_move') {
    return { kind: 'move_first_confirmed', title: 'First confirmed move', body: `A person from outside the region confirmed a move${e.county ? ` to ${e.county}` : ''} by address.`, priority: 'info', href, data: { checkInId: e.checkInId } }
  }
  const said = e.answer === 'YES' ? 'confirmed a hire' : e.answer === 'NO' ? 'said a reported hire did not start' : 'was not sure about a reported hire'
  return { kind: 'move_employer_answered', title: 'Employer answered', body: `${e.company ?? 'An employer'} ${said}.`, priority: e.answer === 'YES' ? 'info' : 'action', href, data: { checkInId: e.checkInId, answer: e.answer } }
}

type Sink = (institutionId: string, n: MoveFeedNotice) => Promise<unknown>
let sink: Sink | null = null

export function setMoveFeedSink(fn: Sink | null): void {
  sink = fn
}

/** A link inside the organization's portal: the feed adds the portal base, so "/i/<slug>/..." loses its first two parts. */
export function portalPath(href: string): string {
  const m = /^\/i\/[^/?#]+(\/[^\s]*)$/.exec(href)
  return m ? m[1] : href
}

/** The feed row for a notice: the first confirmed move once per organization, each employer answer once per check-in. */
export function moveFeedRow(n: MoveFeedNotice) {
  const checkInId = typeof n.data?.checkInId === 'string' ? n.data.checkInId : ''
  return {
    kind: n.kind,
    title: n.title,
    body: n.body,
    href: portalPath(n.href),
    dedupeKey: n.kind === 'move_first_confirmed' ? 'move_first_confirmed' : `move_employer_answered:${checkInId}`,
    priority: n.priority === 'action' ? ('action' as const) : ('normal' as const),
    ...(n.data ? { meta: n.data } : {}),
  }
}

async function defaultSink(): Promise<Sink> {
  const { notifyOrg } = await import('@/lib/notifications/org-notifications')
  return (institutionId, n) => notifyOrg(institutionId, moveFeedRow(n))
}

/** Writes the event to the organization's feed. Best effort: never throws. */
export async function notifyMoveEvent(institutionId: string, event: MoveFeedEvent, href: string): Promise<void> {
  try {
    const write = sink ?? (await defaultSink())
    await write(institutionId, moveFeedNotice(event, href))
  } catch (error) {
    console.error('Move feed notice failed:', error)
  }
}
