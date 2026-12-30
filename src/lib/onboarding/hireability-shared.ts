/** The hireability flow's start (owner decision 2026-12-19): résumé, email, account, and the score on the first login. */
export const HIREABILITY_PATH = '/onboarding/hireability'

/** The profile started on the hireability flow: registered members land on the dashboard with the score first. */
export function hireabilityFirst(journeyDetails: unknown): boolean {
  return typeof (journeyDetails as Record<string, unknown> | null)?.hireabilityFirstAt === 'string'
}

/** The email step of the hireability flow. The title is the owner's line (2026-12-19). */
export const HIREABILITY_ASK = {
  title: 'We can’t help you if we don’t know you.',
  prompt: 'Your résumé is read. Where should we send your score?',
  note: 'We’ll email you a link to open your free account. Your score is the first thing you’ll see.',
  button: 'Send my score',
  sentWhat: 'see your hireability score',
}
