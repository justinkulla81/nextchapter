// A region sign-up (HomepageLead of kind region_job_alert, src/lib/regions/region-signup-actions.ts) as a state grant lead candidate
// (./grant-leads.ts): the state they gave, the follow-up tick for this organization, the target job read from the saved search's
// keyword and role pick and its industry, and the source: "Referrals" when a friend's share link brought them, else the job board.
// Pure; the loader (grant-program-data.ts) hands it rows.

import { alertFilter } from '@/lib/regions/region-board'
import { boardRoleLabel } from '@/lib/regions/board-roles'
import type { RegionConfig } from '@/lib/regions/regions'
import type { GrantProgramConfig } from './grant-config'
import { matchesTargetJob, normalizeState, type LeadCandidate } from './grant-leads'

export interface RegionAlertRow {
  email: string
  createdAt: Date
  homeState: string
  followUpOrg: string | null
  followUpAt: Date | null
  searchQ: string
  situation: string
  confirmedAt: Date | null
  referredBy: string | null
}

export function regionAlertCandidate(a: RegionAlertRow, region: RegionConfig, institutionId: string, cfg: GrantProgramConfig): LeadCandidate {
  const f = alertFilter(region, { searchQ: a.searchQ, industry: a.situation })
  const industry = region.industries.find((i) => i.slug === f.industry)
  return {
    email: cfg.alertNeedsConfirmedEmail && !a.confirmedAt ? null : a.email,
    source: a.referredBy ? 'referral' : 'board',
    at: a.followUpAt ?? a.createdAt,
    state: normalizeState(a.homeState),
    anonymous: false,
    consent: a.followUpOrg === institutionId,
    targetJob: matchesTargetJob([f.q, f.role ? boardRoleLabel(f.role) : null], industry?.buckets ?? [], cfg),
    audience: { ties: false, military: false, midSenior: false },
    county: null,
  }
}
