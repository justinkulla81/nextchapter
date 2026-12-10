// Institution.profile: public, sourced facts the portal shows about a
// college and its region. Multi-tenant: any institution can carry one; the
// demo seed fills it from a fixture. Rules for anything stored here:
//   - every figure has a source URL and the period it describes;
//   - nothing about an individual member, ever;
//   - missing data is omitted, never estimated.

export type Sourced<T> = T & { source: string; sourceUrl?: string | null; asOf?: string | null }

export type InstitutionPhoto = { url: string; alt: string; credit?: string | null; pageUrl?: string | null; license?: string | null }

/** A hub's own splash picture (Workforce, Business, Education and Partner Hub each have one; none repeats another's). */
export type HubHero = { url: string; credit?: string | null; sourceUrl?: string | null }

export type InstitutionProfile = {
  // Set from NextChapter admin › Institutions (src/lib/institution/admin.ts).
  heroImageUrl?: string
  hubHeroes?: Record<string, HubHero>
  tagline?: string
  college?: {
    // The federal IPEDS unit id: links the college to its CollegeProfile
    // record for the peer benchmark (College Scorecard / IPEDS data).
    unitid?: string
    shortName?: string
    city?: string
    state?: string // two-letter
    founded?: number
    mascot?: string
    colors?: string[]
    websiteUrl?: string
    careerCenter?: { name: string; url?: string | null; email?: string | null; phone?: string | null }
    // The office that licenses the college's inventions, for the patents link on the Learn tab.
    techTransfer?: { name: string; url: string }
    /** The entrepreneurship center that gets founder flags (CMU: Swartz Center for Entrepreneurship). */
    entrepreneurshipCenter?: { name: string; url: string }
    // Extra employer names the college posts jobs under (a school or institute), for "Work at" on the alumni job board.
    employerNames?: string[]
    // Published numbers (enrollment, living alumni, outcomes), each sourced.
    facts?: Sourced<{ label: string; value: string }>[]
  }
  photos?: InstitutionPhoto[]
  region?: {
    name: string // e.g. "Washington County, PA" or "Louisville area (KY and IN)"
    state: string // two-letter: the first area's state (older readers)
    counties: string[] // lowercase county names in that state (older readers)
    // Every state and its counties: a college near a border serves both sides
    // (Louisville: Jefferson, Oldham… in KY; Clark, Floyd… in IN). Set from
    // NextChapter admin › Colleges. Read through regionAreas().
    areas?: { state: string; counties: string[] }[]
    unemployment?: Sourced<{ area: string; rate: number; period: string; laborForce?: number | null }>[]
    // Monthly county rate, oldest first, for the trend line.
    unemploymentTrend?: Sourced<{ area: string; points: { period: string; rate: number }[] }>
    medianHouseholdIncome?: Sourced<{ area: string; value: number }>
    topEmployers?: Sourced<{ names: string[] }>
    industries?: Sourced<{ names: string[] }>
  }
  workforce?: {
    board?: Sourced<{ name: string; website?: string | null; counties?: string[]; phone?: string | null }>
    careerLinks?: Sourced<{ name: string; address?: string | null; phone?: string | null; website?: string | null }>[]
  }
  news?: { headline: string; outlet: string; date: string; url: string; summary: string }[]
  // Academic Affairs › Peers: the colleges (IPEDS unit ids) its team chose to be compared with; empty = suggested peers.
  peerUnitids?: string[]
  /** Talent Hub › Compare with peers: the metros (CBSA codes) the organization chose to compare itself with; empty means the suggested peers. */
  metroPeers?: string[]
}

export function readProfile(json: unknown): InstitutionProfile {
  return json && typeof json === 'object' ? (json as InstitutionProfile) : {}
}

// The college's region as state + counties pairs (one per state), whether it
// was saved with areas or the older single state.
export function regionAreas(region: InstitutionProfile['region'] | undefined | null): { state: string; counties: string[] }[] {
  if (!region) return []
  const areas = region.areas?.length ? region.areas : region.state ? [{ state: region.state, counties: region.counties ?? [] }] : []
  return areas.map((a) => ({ state: a.state.toUpperCase(), counties: a.counties.map((c) => c.toLowerCase()) })).filter((a) => a.state)
}
