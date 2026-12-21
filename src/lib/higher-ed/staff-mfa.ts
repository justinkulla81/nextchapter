// An organization's "Require two-step login for staff" setting (Admin › Staff, owner brief 2026-12-21), pure parts. Kept in
// Institution.enabledFeatures.requireStaffMfa; requireWorkspace (./access.ts) sends a staff session that is not at aal2 to
// https://launchyournextchapter.com/i/mfa first.

/** enabledFeatures.requireStaffMfa. */
export const staffMfaRequiredIn = (ef: unknown): boolean => !!ef && typeof ef === 'object' && (ef as Record<string, unknown>).requireStaffMfa === true

const NOT_STAFF_WORKSPACES: readonly string[] = ['candidate', 'employer', 'partnerview']

/**
 * Does the rule apply to this request? Only to a person's own staff seat (not NextChapter support viewing, not a demo), on the
 * org portal's login, in a staff workspace. The people the organization serves (members, member companies, partners) are not asked.
 */
export function staffMfaBlocks(a: { required: boolean; mode: string; via?: string; staffSeats: number; workspace: string }): boolean {
  return a.required && a.mode === 'own' && a.via === 'org' && a.staffSeats > 0 && !NOT_STAFF_WORKSPACES.includes(a.workspace)
}
