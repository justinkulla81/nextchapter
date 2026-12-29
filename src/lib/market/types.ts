/** A job found outside our board (an employer's feed or JSearch) for a member's suggestions. */
export interface JobListing {
  title: string
  companyName: string | null
  location: string | null
  url: string
  description: string | null
}

export interface BlsResult {
  status: 'success' | 'unavailable' | 'fetch_failed'
  socCode: string | null
  areaCode: string | null
  yoyChangePct: number | null
  error: string | null
}

export interface MarketConditionsInput {
  roleType: string | null
  primaryFunction: string | null
  city: string | null
  state: string | null
  /** Without these there is no in-industry count (openRolesInIndustry is null, not zero). */
  targetIndustries?: string[]
}

export interface MarketConditions {
  dataAvailable: boolean
  /** Open roles on our own job board for the target's kind of work, level and state (own-counts.ts). */
  openRoles: number | null
  /** The same, in the member's target industries: a minimum, since some jobs name no industry. */
  openRolesInIndustry: number | null
  /** What was counted, to print after the number: "director-level Operations roles in Massachusetts". */
  openRolesLabel: string | null
  blsSocCode: string | null
  blsAreaCode: string | null
  blsYoyChangePct: number | null
  blsError: string | null
  fromCache: boolean
}
