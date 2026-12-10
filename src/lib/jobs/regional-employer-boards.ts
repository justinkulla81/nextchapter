// The region and the employer job boards read by the weekly regional employer feed (regional-employer-feed.ts).
//
// Region: the Louisville area as One Louisville's Live in Lou board defines it, 9 Kentucky counties (Bullitt, Hardin, Henry,
// Jefferson, Meade, Nelson, Oldham, Shelby, Spencer) and 3 Indiana counties (Clark, Floyd, Harrison). A job counts when its
// location names one of the region's towns with the right state.
//
// Boards: the region's large private employers (and a few public bodies no other feed reads) whose own job system was found
// from their careers page (docs/louisville/top-employers-coverage.csv, scripts/louisville/probe_sites.py), 2026-12-10.
// A national employer's Workday board is read with searchText 'Louisville', an Oracle board within a radius, a Jibe board
// around a place and a Phenom board by state, so a run lists only (or mostly) local jobs. Job addresses are written the
// way each career site links them, which is also how the crawler stores them, so a job already imported is not fetched
// again. Add a board by adding a line.
import type { WorkdayBoard } from '@/lib/jobs/gov-workday-core'
import type { UkgBoard } from '@/lib/jobs/gov-ukg-core'
import type { OracleBoard } from '@/lib/jobs/gov-oracle-core'
import type { AmazonBoard, JibeBoard, PhenomBoard, SlugBoard } from '@/lib/jobs/regional-ats-core'

export interface RegionalBoard {
  employer: string
  place: string
  /** Every job on the board is in the region, though its list names campuses or buildings rather than towns (a university). */
  allLocal?: boolean
  /** A public body's board: titles are first read with the government feeds' title list (regional-screen.ts). */
  public?: boolean
}

const KY_TOWNS = [
  'louisville', 'jeffersontown', 'st matthews', 'saint matthews', 'shively', 'lyndon', 'middletown', 'prospect', 'anchorage',
  'shepherdsville', 'mount washington', 'mt washington', 'hillview', 'lebanon junction', 'elizabethtown', 'radcliff',
  'vine grove', 'fort knox', 'ft knox', 'bardstown', 'la grange', 'lagrange', 'crestwood', 'pewee valley', 'shelbyville',
  'simpsonville', 'taylorsville', 'brandenburg', 'muldraugh', 'new castle', 'eminence', 'fairdale', 'okolona', 'fern creek',
  'valley station', 'pleasureville', 'campbellsburg', 'goshen', 'buckner', 'sonora', 'upton', 'bloomfield', 'boston',
  'new haven', 'coxs creek', 'west point', 'glendale', 'cecilia', 'rineyville', 'ekron', 'payneville', 'mount eden',
  'fisherville', 'smithfield', 'douglass hills', 'hurstbourne', 'indian hills',
]
const IN_TOWNS = [
  'jeffersonville', 'clarksville', 'sellersburg', 'charlestown', 'new albany', 'floyds knobs', 'georgetown', 'corydon',
  'henryville', 'borden', 'lanesville', 'elizabeth', 'utica', 'memphis', 'greenville', 'palmyra', 'new salisbury', 'mauckport',
  'laconia', 'ramsey', 'depauw', 'marysville', 'otisco', 'galena', 'starlight',
]
const word = (towns: string[]) => new RegExp(`\\b(${towns.map((t) => t.replace(/ /g, '\\s')).join('|')})\\b`)
const KY_TOWN = word(KY_TOWNS)
const IN_TOWN = word(IN_TOWNS)
// Other states that have a Louisville (Colorado, Ohio, Georgia, Mississippi, Nebraska, Tennessee, Illinois).
const OTHER_LOUISVILLE = /\b(co|colorado|oh|ohio|ga|georgia|ms|mississippi|ne|nebraska|tn|tennessee|il|illinois)\b/

const SPELLING: Record<string, string> = {
  'st matthews': 'St. Matthews', 'saint matthews': 'St. Matthews', 'mt washington': 'Mount Washington', 'ft knox': 'Fort Knox',
  lagrange: 'La Grange', 'coxs creek': "Cox's Creek",
}
const titleCase = (t: string) => SPELLING[t] ?? t.replace(/\b[a-z]/g, (c) => c.toUpperCase())

/**
 * The region town and state a job location names ("Louisville, KY", "USA-KY-Louisville", "New Albany, Indiana"), or null when
 * it names none. Stored as the row's locationCity and locationState, which the place pages and region counts read.
 */
export function regionPlace(location: string | null | undefined): { city: string; state: 'KY' | 'IN' } | null {
  const s = (location ?? '').toLowerCase().replace(/[.,'’\-_/|()]/g, ' ').replace(/\s+/g, ' ')
  if (!s.trim()) return null
  const ky = /\b(ky|kentucky)\b/.test(s)
  const town = ky ? KY_TOWN.exec(s) : null
  if (town) return { city: titleCase(town[1].replace(/\s+/g, ' ')), state: 'KY' }
  if (/\blouisville\b/.test(s) && !OTHER_LOUISVILLE.test(s)) return { city: 'Louisville', state: 'KY' }
  const inTown = /\b(in|indiana)\b/.test(s) ? IN_TOWN.exec(s) : null
  if (inTown) return { city: titleCase(inTown[1].replace(/\s+/g, ' ')), state: 'IN' }
  return null
}

/** True when a job location names a town in the Louisville region. */
export const inRegion = (location: string | null | undefined): boolean => regionPlace(location) !== null

const LOU = 'Louisville, KY'
const LOUISVILLE_40_MILES = { lat: 38.2527, lng: -85.7585, miles: 40 }
const local = (host: string, site: string, employer: string, place = LOU): WorkdayBoard & RegionalBoard => ({ host, site, employer, place })
// A national board's place is 'United States': a job whose own location cannot be read is then never taken as local.
const national = (host: string, site: string, employer: string, searchText = 'Louisville'): WorkdayBoard & RegionalBoard => ({ host, site, employer, place: 'United States', searchText })

export const REGIONAL_WORKDAY_BOARDS: (WorkdayBoard & RegionalBoard)[] = [
  // Headquartered or mostly in the region: the whole board is read and each job's location checked.
  local('haier.wd3', 'GE_Appliances', 'GE Appliances'),
  local('uoflhealth.wd1', 'UofLHealthCareers', 'UofL Health'),
  local('bhs.wd1', 'careers', 'Baptist Health'),
  local('bf.wd5', 'USA_Canada', 'Brown-Forman'),
  national('texasroadhouse.wd12', 'externaljobboard', 'Texas Roadhouse'),
  local('sevencounties.wd5', 'SevenCountiesCareers', 'Seven Counties Services'),
  // National boards, read for their Louisville jobs.
  national('humana.wd5', 'Humana_External_Career_Site', 'Humana'),
  national('papajohns.wd1', 'PapaJohnsCareers', "Papa John's"),
  national('elevancehealth.wd1', 'ANT', 'Elevance Health'),
  national('waystar.wd1', 'Waystar', 'Waystar'),
  national('fifththird.wd5', '53careers', 'Fifth Third Bank'),
  national('pnc.wd5', 'External', 'PNC'),
  national('truist.wd1', 'Careers', 'Truist'),
  national('usbank.wd1', 'US_Bank_Careers', 'U.S. Bank'),
  national('mmc.wd1', 'MMC', 'Marsh McLennan'),
  national('ceritypartners.wd12', 'ceritypartnerscareers', 'Cerity Partners'),
  national('hilbgroup.wd5', 'HG-Careers', 'The Hilb Group'),
  national('mckesson.wd3', 'External_Careers', 'McKesson'),
  national('roche.wd3', 'ROG-A2O-GENE', 'Genentech'),
  national('amgen.wd1', 'Careers', 'Amgen'),
  national('valeris.wd108', 'Valeris', 'Valeris'),
  national('packsize.wd108', 'Packsize_Careers', 'Packsize'),
  national('marmon.wd501', 'Marmon_Careers', 'Marmon'),
  national('stvinc.wd5', 'stv', 'STV'),
  national('danaher.wd1', 'DanaherJobs', 'Danaher'),
  national('stryker.wd1', 'StrykerCareers', 'Stryker'),
  national('jci.wd5', 'JCI', 'Johnson Controls'),
  national('tranetechnologies.wd12', 'Trane_Technologies_Careers', 'Trane Technologies'),
  national('sbdinc.wd1', 'Stanley_Black_Decker_Career_Site', 'Stanley Black & Decker'),
  national('diageo.wd3', 'Diageo_Careers', 'Diageo'),
  national('bacardi.wd3', 'Jobs_Bacardi', 'Bacardi'),
  national('gfs.wd5', 'usjobs-gen-gfs', 'Gordon Food Service'),
  national('ryder.wd5', 'RyderCareers', 'Ryder'),
  national('iheartmedia.wd5', 'External_iHM', 'iHeartMedia'),
  national('outfrontmedia.wd1', 'outfrontmedia', 'OUTFRONT Media'),
  national('canadiansolar.wd5', 'CanadianSolar', 'Canadian Solar', 'Jeffersonville'),
  // Second round (2026-12-10): the region's university (its list names campuses, not towns), a college campus, and national
  // retailer and a pharmacy chain with many local stores and offices.
  { ...local('uofl.wd1', 'UofLCareerSite', 'University of Louisville'), allLocal: true, public: true },
  { ...national('ivytech.wd1', 'Ivy_Tech_Careers', 'Ivy Tech Community College', 'Sellersburg'), public: true },
  national('cvshealth.wd1', 'CVS_Health_Careers', 'CVS Health'),
  national('target.wd5', 'targetcareers', 'Target'),
]

export const REGIONAL_UKG_BOARDS: (UkgBoard & RegionalBoard)[] = [
  { host: 'recruiting.ultipro.com', tenant: 'REP1009RBTCO', guid: '14c95af9-22e9-47a9-a87a-9700767f54b6', employer: 'Republic Bank', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'COM1019CTDI1', guid: 'ab728dae-48cf-43af-8869-6b591e5d9495', employer: 'CTDI', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'LNF1000LNF', guid: '663d4f38-ed08-480f-9a15-5c85b567a2b7', employer: 'L&N Federal Credit Union', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'LOU1003LRAA', guid: '7fd6618d-75fe-4b72-8219-9e54ff93777e', employer: 'Louisville Regional Airport Authority', place: LOU, public: true },
  { host: 'recruiting.ultipro.com', tenant: 'GRA1017GRYT', guid: 'ae441110-89bd-444d-8ad2-b76c7b9db7a9', employer: 'Gray Media', place: LOU },
  { host: 'recruiting2.ultipro.com', tenant: 'HIG1010HIGG', guid: '445d7d1d-5db5-4658-8aa2-80a47743a0c0', employer: 'Higginbotham', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'PAR1025PNATB', guid: '78198a68-8e94-4f76-b970-3a27214b2ee3', employer: 'Park National Bank', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'ENT1009ECIL', guid: '1b4be54c-315b-446b-8e3d-1d8f4a7814a3', employer: 'The Cordish Companies', place: LOU },
]

export const REGIONAL_ORACLE_BOARDS: (OracleBoard & RegionalBoard)[] = [
  { host: 'efds.fa.em5.oraclecloud.com', site: 'CX_1', employer: 'Ford Motor Company', place: LOU },
  { host: 'hcun.fa.us2.oraclecloud.com', site: 'CX_1', employer: 'Metalsa', place: 'Elizabethtown, KY' },
  { host: 'ibrojb.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Louisville Water Company', place: LOU, public: true },
  { host: 'hckd.fa.us2.oraclecloud.com', site: 'CX_1', employer: 'Molina Healthcare', place: LOU },
  { host: 'fa-evdq-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_2001', employer: 'Computershare', place: LOU },
  // Kroger's national board, read within 40 miles of downtown Louisville (its Louisville division office and stores). Site CX
  // is the one its career site links to (and the crawler stores).
  { host: 'eluq.fa.us2.oraclecloud.com', site: 'CX', employer: 'Kroger', place: LOU, near: LOUISVILLE_40_MILES },
]

export const REGIONAL_GREENHOUSE_BOARDS: (RegionalBoard & { token: string })[] = [
  { token: 'aec', employer: 'Air Equipment Company', place: LOU },
  { token: 'foundationriskpartners', employer: 'Foundation Risk Partners', place: LOU },
]

export const REGIONAL_ASHBY_BOARDS: (RegionalBoard & { token: string })[] = [
  { token: 'mariner-careers', employer: 'Mariner Wealth Advisors', place: LOU },
]

// Jibe (iCIMS's career sites). Norton Healthcare's board is all local; Trilogy's is national, read around Louisville.
export const REGIONAL_JIBE_BOARDS: (JibeBoard & RegionalBoard)[] = [
  { host: 'www.nortonhealthcarecareers.com', employer: 'Norton Healthcare', place: LOU },
  { host: 'jobs.trilogyhs.com', employer: 'Trilogy Health Services', place: LOU, near: LOU },
]

// Phenom career sites, read by state (Kentucky, Indiana) and kept to the region's towns.
export const REGIONAL_PHENOM_BOARDS: (PhenomBoard & RegionalBoard)[] = [
  { host: 'www.jobs-ups.com', path: 'us/en', lang: 'en_us', country: 'us', link: 'seq-title', employer: 'UPS', place: LOU },
  { host: 'talent.lowes.com', path: 'us/en', lang: 'en_us', country: 'us', link: 'id', employer: "Lowe's", place: LOU },
]

// Amazon's own job search, by town (its corporate, operations-management and data-center jobs; hourly warehouse hiring is
// on a separate site).
export const REGIONAL_AMAZON_BOARDS: (AmazonBoard & RegionalBoard)[] = [
  {
    employer: 'Amazon', place: LOU,
    cities: ['Louisville', 'Shepherdsville', 'Jeffersonville', 'Clarksville', 'New Albany', 'Sellersburg', 'Charlestown', 'Elizabethtown', 'Shelbyville', 'Bardstown', 'Radcliff'],
  },
]

// The chamber's smaller members on Breezy and BambooHR (scripts/jobsreport/sources/louisville-members-2026-12-10.json).
export const REGIONAL_BREEZY_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'southern-seminary', employer: 'Southern Baptist Theological Seminary', place: LOU },
  { slug: 'ats-automation', employer: 'ATS Integrated Solutions', place: LOU },
  { slug: 'hidden-talent', employer: 'Hidden Talent', place: LOU },
  { slug: 'cornbread-hemp', employer: 'Cornbread Hemp', place: LOU },
  { slug: 'climavision', employer: 'Climavision', place: LOU },
  { slug: 'blessings-in-a-backpack', employer: 'Blessings in a Backpack', place: LOU },
]
export const REGIONAL_BAMBOOHR_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'malonesolutions', employer: 'Malone Solutions', place: LOU },
  { slug: 'idainc', employer: 'ID&A, Inc.', place: LOU },
  { slug: 'solidlight', employer: 'Solid Light', place: LOU },
  { slug: 'cityofjeff', employer: 'City of Jeffersonville', place: 'Jeffersonville, IN', category: 'public_sector', public: true },
]
