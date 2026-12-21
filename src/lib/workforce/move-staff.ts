import type { AccessToken } from '@/lib/higher-ed/workspaces'

// Who counts as the organization's own staff for move verification: names and the movers list are shown to them only. A read-only
// viewer seat (a board member, a funder) sees numbers only, under the privacy rule. Pure, so it is tested without a session.
// WORKFORCE_PARTNER is the local workforce board's staff (another organization), so it is not staff here.
const STAFF: AccessToken[] = ['INSTITUTION_ADMIN', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS']

export function isMoverStaff(ctx: { tokens: ReadonlySet<AccessToken>; mode: string }): boolean {
  if (ctx.mode === 'view-as') return false
  return STAFF.some((t) => ctx.tokens.has(t))
}
