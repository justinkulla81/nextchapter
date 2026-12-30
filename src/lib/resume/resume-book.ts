/**
 * Whether someone chose to be in the Résumé Book. Nobody is in it until they say so (owner decision, 2026-12-30): the column still
 * defaults to true, so an unanswered default (no confirmedAt) counts as no. Every checkbox and status line reads this, not the column.
 */
export function inResumeBook(profile: { resumeBookOptIn: boolean; resumeBookOptInConfirmedAt: Date | null } | null | undefined): boolean {
  return !!profile?.resumeBookOptIn && !!profile.resumeBookOptInConfirmedAt
}
