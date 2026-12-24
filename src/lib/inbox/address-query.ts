// How the owner's inboxes (news@, layoffs@, advice@, research@) find new mail. Pure, so it can be tested alone.

/** Gmail ids listed per run. The owner may send a burst, so a run looks well past the few it has time to handle. */
export const LIST_EMAILS = 50

/** The Gmail search for the owner's mail to one address, however it was addressed: one email may go to several at once. */
export function ownerMailQuery(address: string, senders: string[], lookback: string): string {
  return `{to:${address} cc:${address} bcc:${address}} from:(${senders.join(' OR ')}) newer_than:${lookback}`
}

/** The unhandled ones, oldest first, at most `max`: what is left over is still unhandled, so the next run takes it. */
export function nextToHandle<T>(newestFirst: T[], handled: (m: T) => boolean, max: number): T[] {
  return newestFirst.filter((m) => !handled(m)).reverse().slice(0, max)
}
