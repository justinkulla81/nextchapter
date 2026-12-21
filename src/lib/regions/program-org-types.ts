// Who gets the regional program package (owner, 2026-12-21): the "Your plan" tab, the Essentials/Complete gating and previews
// (./plan-items.ts), the partner benefits (./partner-benefits.ts) and the growth path bar (./growth-path.ts). One list, so a chamber
// gets exactly what an economic development organization gets. An organization that is both has one orgType, so it gets it once.
// Workforce boards, colleges, community organizations (and job centers) are not on it. Pure and client-safe.

export const REGIONAL_PROGRAM_ORG_TYPES = ['ECONOMIC_DEVELOPMENT', 'CHAMBER'] as const

export type RegionalProgramOrgType = (typeof REGIONAL_PROGRAM_ORG_TYPES)[number]

/** Whether an organization of this type gets the regional program package. */
export const isRegionalProgramOrg = (orgType: string | null | undefined): orgType is RegionalProgramOrgType =>
  !!orgType && (REGIONAL_PROGRAM_ORG_TYPES as readonly string[]).includes(orgType)
