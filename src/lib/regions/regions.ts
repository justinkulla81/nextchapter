// Regions: a set of counties an organization (an economic development group, a regional campaign) wants its own job board and
// sign-ups for. Pure and client-safe: no database and no bundled place data here (that is region-place.ts, server and tests only).
//
// The first region is One Louisville's 12 counties. It is not the Census Louisville metro (CBSA 31140): One Louisville adds Hardin
// (Elizabethtown) and leaves out Trimble (KY) and Washington (IN), so the counties are listed here by FIPS, not read from the metro.

import type { BoardRole } from './board-roles'

export interface RegionCounty {
  fips: string
  name: string
  state: string
}

/** One entry of a region's own industry list, mapped onto our industry buckets (src/lib/constants/industry-buckets.ts). */
export interface RegionIndustry {
  slug: string
  label: string
  /** Our bucket names that count as this industry. A job's industry is read with bucketFromIndustryText. */
  buckets: string[]
}

export interface RegionConfig {
  slug: string
  /** What the board calls the place ("Greater Louisville"). */
  name: string
  /** The organization the region belongs to. */
  orgName: string
  /** The state the region is mainly in: onboarding's place when a sign-up names only the region. */
  primaryState: string
  states: string[]
  counties: RegionCounty[]
  industries: RegionIndustry[]
  /** Where the industry list came from, said plainly on the board's methods note. */
  industriesNote: string
  /** Sites allowed to put the embed (/embed/region-jobs/<slug>) in an iframe. Set in next.config.ts from this list. */
  embedOrigins: string[]
  /** utm_campaign / from values that mark a sign-up as this region's campaign (matched as a substring, lowercased). */
  campaignKeys: string[]
  /** The Census metro (CBSA) of the region's anchor city, so a "jobs in <city>" link for that city opens the region board. */
  homeCbsa?: string
  /**
   * The organization portal (Institution.slug) whose board settings this region's board and embed follow: the employers it shows,
   * the jobs it pins (enabledFeatures.boardCuration, src/lib/regions/board-owner.ts). None: the board shows every job.
   */
  ownerSlug?: string
  /** The role quick picks the board offers (board-roles.ts), for the roles the organization recruits for. None: no quick picks. */
  rolePicks?: BoardRole[]
}

// [CHECK] Live in Lou's own industry list (~27 entries) has not been supplied yet. This list is derived from our own 27 industry
// buckets, grouped into the sectors the region markets itself on, so that every classified job lands in exactly one entry. Replace
// the labels (and regroup the buckets) with Live in Lou's list when they send it; nothing else needs to change.
// One Louisville's five target industries (its talent study, 2026-12-23) come first, each its own choice: automotive, defense and
// aerospace, food and beverage (bourbon included), life sciences, logistics and distribution. They were split out of "Manufacturing,
// including food, beverage and bourbon" and "Healthcare and life sciences"; the retired slug is mapped in region-board.ts
// (RETIRED_INDUSTRIES), so old links and saved searches still filter.
const LOUISVILLE_INDUSTRIES: RegionIndustry[] = [
  { slug: 'automotive', label: 'Automotive', buckets: ['Automotive & Mobility'] },
  { slug: 'aerospace-defense', label: 'Defense and aerospace', buckets: ['Aerospace & Defense'] },
  { slug: 'food-beverage', label: 'Food and beverage', buckets: ['Agriculture & Food Production', 'Consumer Packaged Goods'] },
  { slug: 'life-sciences', label: 'Life sciences', buckets: ['Pharmaceuticals & Biotech', 'Medical Devices'] },
  { slug: 'logistics', label: 'Logistics and distribution', buckets: ['Transportation & Logistics'] },
  { slug: 'healthcare', label: 'Healthcare', buckets: ['Healthcare & Hospital Systems'] },
  { slug: 'manufacturing', label: 'Manufacturing (other)', buckets: ['Manufacturing & Industrial'] },
  { slug: 'finance-insurance', label: 'Finance and insurance', buckets: ['Financial Services & Banking', 'Insurance', 'Venture Capital & Private Equity'] },
  { slug: 'business-services', label: 'Business and professional services', buckets: ['Professional Services & Consulting', 'Accounting & Audit', 'Legal Services', 'Staffing & Human Capital'] },
  { slug: 'technology', label: 'Technology', buckets: ['Technology & Software', 'Telecommunications'] },
  { slug: 'retail-hospitality', label: 'Retail, hospitality and tourism', buckets: ['Retail & E-commerce', 'Hospitality, Travel & Food Service'] },
  { slug: 'construction-real-estate', label: 'Construction and real estate', buckets: ['Construction & Real Estate'] },
  { slug: 'energy-utilities', label: 'Energy and utilities', buckets: ['Energy & Utilities'] },
  { slug: 'education', label: 'Education', buckets: ['Education & EdTech'] },
  { slug: 'government-nonprofit', label: 'Government and nonprofit', buckets: ['Government & Public Sector', 'Non-profit & Social Impact'] },
  { slug: 'media-marketing', label: 'Media, marketing and creative', buckets: ['Media & Entertainment', 'Advertising, Marketing & PR'] },
]

export const REGIONS: RegionConfig[] = [
  {
    slug: 'louisville-ky',
    homeCbsa: '31140',
    name: 'Greater Louisville',
    orgName: 'One Louisville',
    // One Louisville's portal (the only One Louisville organization on 2026-12-21). Its Talent Hub › Board curation sets the board.
    ownerSlug: 'demo-one-louisville-e8d04',
    primaryState: 'KY',
    states: ['KY', 'IN'],
    counties: [
      { fips: '21111', name: 'Jefferson County', state: 'KY' },
      { fips: '21029', name: 'Bullitt County', state: 'KY' },
      { fips: '21093', name: 'Hardin County', state: 'KY' },
      { fips: '21103', name: 'Henry County', state: 'KY' },
      { fips: '21163', name: 'Meade County', state: 'KY' },
      { fips: '21179', name: 'Nelson County', state: 'KY' },
      { fips: '21185', name: 'Oldham County', state: 'KY' },
      { fips: '21211', name: 'Shelby County', state: 'KY' },
      { fips: '21215', name: 'Spencer County', state: 'KY' },
      { fips: '18019', name: 'Clark County', state: 'IN' },
      { fips: '18043', name: 'Floyd County', state: 'IN' },
      { fips: '18061', name: 'Harrison County', state: 'IN' },
    ],
    industries: LOUISVILLE_INDUSTRIES,
    // One Louisville's target roles (its talent study, 2026-12-23).
    rolePicks: ['engineering', 'logistics-management', 'lab-science'],
    industriesNote: 'Industries are grouped from each employer’s industry; the list will follow Live in Lou’s own industries.',
    embedOrigins: ['https://liveinlou.com', 'https://www.liveinlou.com'],
    campaignKeys: ['onelouisville', 'one-louisville', 'one_louisville', 'liveinlou', 'live-in-lou'],
  },
]

const BY_SLUG = new Map(REGIONS.map((r) => [r.slug, r]))
export const regionBySlug = (slug: string | null | undefined): RegionConfig | null => (slug ? BY_SLUG.get(slug) ?? null : null)

export const regionBoardPath = (slug: string) => `/jobs/region/${slug}`
export const regionEmbedPath = (slug: string) => `/embed/region-jobs/${slug}`

/** Where a "jobs in <home city>" link goes: the region board when the city anchors a region, else the job search for the city. */
export function homeJobsPath(home: { city: string; state: string; cbsa?: string | null }): string {
  const region = home.cbsa ? REGIONS.find((r) => r.homeCbsa === home.cbsa) : undefined
  return region ? regionBoardPath(region.slug) : `/jobs?loc=${encodeURIComponent(`${home.city}, ${home.state}`)}`
}

/** The region a campaign link names (utm_campaign, utm_source or from), or null. */
export function regionFromCampaign(params: Record<string, string | string[] | undefined>): RegionConfig | null {
  const vals = ['utm_campaign', 'utm_source', 'from'].map((k) => params[k]).flatMap((v) => (Array.isArray(v) ? v : v ? [v] : [])).map((v) => v.toLowerCase())
  if (!vals.length) return null
  return REGIONS.find((r) => r.campaignKeys.some((k) => vals.some((v) => v.includes(k)))) ?? null
}
