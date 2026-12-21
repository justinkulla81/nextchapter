import 'server-only'

// The organization's live feed, as move verification writes to it. The feed itself (OrgNotification, notifyOrg) is being built
// separately; when it lands, it registers itself here once at module load:
//   setMoveFeedSink((institutionId, n) => notifyOrg(institutionId, n))
// Until then this is a no-op (the PostHog events still fire). Items carry counts and company names only, never a person's name.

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

/** Writes the event to the organization's feed, if the feed is wired. Best effort: never throws. */
export async function notifyMoveEvent(institutionId: string, event: MoveFeedEvent, href: string): Promise<void> {
  if (!sink) return
  try {
    await sink(institutionId, moveFeedNotice(event, href))
  } catch (error) {
    console.error('Move feed notice failed:', error)
  }
}
