/** The hireability flow's start (owner decision 2026-12-19): résumé, email, account, and the score on the first login. */
export const HIREABILITY_PATH = '/onboarding/hireability'

/** The profile started on the hireability flow: registered members land on the dashboard with the score first. */
export function hireabilityFirst(journeyDetails: unknown): boolean {
  return typeof (journeyDetails as Record<string, unknown> | null)?.hireabilityFirstAt === 'string'
}
