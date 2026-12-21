import 'server-only'
import type { InstitutionOrgType } from '@prisma/client'
import { memoTtl } from '@/lib/db/heavy'
import { readProfile, regionAreas } from '@/lib/higher-ed/profile'
import { opportunitiesForKinds, type StoredOpportunity } from '@/lib/funding-opportunities/store'
import { fitsEconomicDevelopment, kindsForCustomerType, type ApplicantKind } from '@/lib/funding-opportunities/eligibility'
import { readLocal } from './local'

// "Funding for your region" in the Workforce Hub's funding area: open grants and forecasts (FundingOpportunity, filled by the
// funding-opportunities cron) that an organization of this type could apply for or partner on, in its state or nationwide.
// Data use: one read of up to 500 narrow open rows (~400 B each, ~0.2 MB), held an hour per (type, state) per instance;
// a few dozen views a day stay under 0.01 GB a day. A missing table reads as no grants.

export const REGION_FUNDING_MAX = 6

/** The applicant kinds a workforce customer is, for the eligibility match. */
export function kindsForOrgType(t: InstitutionOrgType | null | undefined): ApplicantKind[] {
  switch (t) {
    case 'ECONOMIC_DEVELOPMENT': return kindsForCustomerType('ECON_DEV')
    case 'WORKFORCE_BOARD': return kindsForCustomerType('WIOA_BOARD')
    case 'CHAMBER': return kindsForCustomerType('CHAMBER')
    case 'COMMUNITY_ORG': return kindsForCustomerType('WORKFORCE_NONPROFIT')
    case 'COLLEGE': return kindsForCustomerType('HIGHER_ED')
    default: return []
  }
}

/** The organization's state: its region's first state, else its "stay local" anchor. */
export function orgState(inst: { profile: unknown; enabledFeatures: unknown }): string | null {
  return regionAreas(readProfile(inst.profile).region)[0]?.state ?? readLocal(inst.enabledFeatures)?.anchorState ?? null
}

const held = memoTtl(60 * 60_000, (kinds: ApplicantKind[], state: string | null) => `${kinds.join(',')}|${state ?? ''}`, (kinds: ApplicantKind[], state: string | null) =>
  // 50 of the one 500-row read, so a narrowed list (economic development) still fills its six; no extra read.
  opportunitiesForKinds(kinds, { state, limit: 50 }),
)

export async function regionFunding(inst: { orgType: InstitutionOrgType | null; profile: unknown; enabledFeatures: unknown }): Promise<{ state: string | null; rows: StoredOpportunity[] }> {
  const state = orgState(inst)
  const kinds = kindsForOrgType(inst.orgType)
  if (!kinds.length) return { state, rows: [] }
  const rows = await held(kinds, state).catch(() => [] as StoredOpportunity[])
  // An economic development organization sees economic and workforce development money only (eligibility.ts).
  const fit = inst.orgType === 'ECONOMIC_DEVELOPMENT' ? rows.filter(fitsEconomicDevelopment) : rows
  return { state, rows: fit.slice(0, REGION_FUNDING_MAX) }
}
