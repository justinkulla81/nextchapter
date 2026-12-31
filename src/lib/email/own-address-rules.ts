import type { ResendEvent } from '@/lib/mailing/tracking'
import { bareAddress } from '@/lib/outreach/event-rules'

/** `email.suppressed`: Resend did not try, because the address bounced before. */
const UNDELIVERED = new Set(['email.bounced', 'email.suppressed', 'email.failed'])

/** The @launchyournextchapter.com recipients of an email that was not delivered; empty for any other event. */
export function undeliveredOwnAddresses(event: ResendEvent): string[] {
  if (!UNDELIVERED.has(event.type)) return []
  const own = (event.data?.to ?? []).map(bareAddress).filter((a): a is string => !!a && a.endsWith('@launchyournextchapter.com'))
  return [...new Set(own)]
}
