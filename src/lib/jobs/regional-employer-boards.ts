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
import type { AdpBoard, AmazonBoard, IsolvedBoard, JibeBoard, NeogovAgencyBoard, NeogovPlaceBoard, PhenomBoard, SlugBoard } from '@/lib/jobs/regional-ats-core'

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

/** Every region town as regionPlace writes it on a row (locationCity), by state: the region's rows are counted by these. */
export const REGION_TOWN_NAMES: { KY: string[]; IN: string[] } = {
  KY: [...new Set(KY_TOWNS.map(titleCase))],
  IN: [...new Set(IN_TOWNS.map(titleCase))],
}

/** True when a job location names a town in the Louisville region. */
export const inRegion = (location: string | null | undefined): boolean => regionPlace(location) !== null

const LOU = 'Louisville, KY'
const LOUISVILLE_40_MILES = { lat: 38.2527, lng: -85.7585, miles: 40 }
const local = (host: string, site: string, employer: string, place = LOU): WorkdayBoard & RegionalBoard => ({ host, site, employer, place })
// A national board's place is 'United States': a job whose own location cannot be read is then never taken as local.
const national = (host: string, site: string, employer: string, searchText = 'Louisville'): WorkdayBoard & RegionalBoard => ({ host, site, employer, place: 'United States', searchText })

// 2026-12-21: Workday's job API on the wd1, wd3 and wd5 hosts (UofL Health, Baptist Health, GE Appliances, Brown-Forman, Papa
// John's, Fifth Third, Humana, the University of Louisville) answers our servers with a Cloudflare bot check (cf-mitigated:
// challenge), so those boards list nothing here; only wd12/wd108 boards were read on 2026-12-16. They stay listed so a board that
// answers again is read; the jobs come from the crawler, from the employer's own career site where one carries job data
// (UofL Health: employer-sitemap-boards.ts), or from the employer (docs/louisville/outreach-blocked-employers.csv).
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
  // Third round (2026-12-21): Workday sites from the crawler's tenant lists (scripts/jobsreport/sources/workday-*.json, 2,401
  // sites) that answered a search for the region's towns with jobs located there: health care, accounting and consulting
  // offices, plants and sales territories.
  national('humana.wd5', 'CenterWell_External_Career_Site', 'CenterWell (Humana)'),
  national('freseniusmedicalcare.wd3', 'fme', 'Fresenius Medical Care'),
  national('sysco.wd5', 'syscocareers', 'Sysco'),
  national('republic.wd5', 'Republic', 'Republic Services'),
  national('conagrabrands.wd1', 'Careers_US', 'Conagra Brands'),
  national('optioncare.wd1', 'OptionCare', 'Option Care Health'),
  national('chewy.wd5', 'External', 'Chewy'),
  national('comfortsystemsusa.wd1', 'Amteckcareers', 'Amteck'),
  national('att.wd1', 'ATTGeneral', 'AT&T'),
  national('smithnephew.wd5', 'External', 'Smith & Nephew'),
  national('chemours.wd103', 'Chemours', 'Chemours'),
  national('baird.wd1', 'Careers', 'Baird'),
  national('pwc.wd3', 'US_Experienced_Careers', 'PwC'),
  national('crowe.wd12', 'External_Careers', 'Crowe'),
  national('aes.wd1', 'AES_US', 'AES'),
  national('gsk.wd5', 'GSKCareers', 'GSK'),
  national('cna.wd1', 'CNA_Careers', 'CNA'),
  national('argenx.wd3', 'External_Careers', 'argenx'),
  national('corebridgefinancial.wd1', 'CorebridgeFinancial', 'Corebridge Financial'),
  national('colliers.wd3', 'Colliers-External-Career-Site', 'Colliers'),
  national('optiv.wd5', 'Optiv_Careers', 'Optiv'),
  national('abbott.wd5', 'abbottcareers', 'Abbott'),
  national('lilly.wd115', 'LLY', 'Eli Lilly and Company'),
  { ...national('campbellsville.wd1', 'CU', 'Campbellsville University'), public: true },
]

export const REGIONAL_UKG_BOARDS: (UkgBoard & RegionalBoard)[] = [
  { host: 'recruiting.ultipro.com', tenant: 'REP1009RBTCO', guid: '14c95af9-22e9-47a9-a87a-9700767f54b6', employer: 'Republic Bank', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'COM1019CTDI1', guid: 'ab728dae-48cf-43af-8869-6b591e5d9495', employer: 'CTDI', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'LNF1000LNF', guid: '663d4f38-ed08-480f-9a15-5c85b567a2b7', employer: 'L&N Federal Credit Union', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'LOU1003LRAA', guid: '7fd6618d-75fe-4b72-8219-9e54ff93777e', employer: 'Louisville Regional Airport Authority', place: LOU, public: true },
  { host: 'recruiting.ultipro.com', tenant: 'GRA1017GRYT', guid: 'ae441110-89bd-444d-8ad2-b76c7b9db7a9', employer: 'Gray Media', place: LOU },
  { host: 'recruiting2.ultipro.com', tenant: 'HIG1010HIGG', guid: '445d7d1d-5db5-4658-8aa2-80a47743a0c0', employer: 'Higginbotham', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'PAR1025PNATB', guid: '78198a68-8e94-4f76-b970-3a27214b2ee3', employer: 'Park National Bank', place: LOU },
  { host: 'recruiting.ultipro.com', tenant: 'MEY1000MEYER', guid: '7a970c3d-b076-4042-8735-673b5e5508ac', employer: 'Meyer Corporation', place: 'Jeffersonville, IN' },
  { host: 'recruiting.ultipro.com', tenant: 'RUM1000RUMP', guid: '22b92ea2-fdf4-497d-abd0-f9fa2b1b666b', employer: 'Rumpke', place: LOU },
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
  // Rogers Group's quarries and offices, within 40 miles (2026-12-21).
  { host: 'hdhf.fa.us6.oraclecloud.com', site: 'CX_2001', employer: 'Rogers Group', place: LOU, near: LOUISVILLE_40_MILES },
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
// ADP Workforce Now career centers (the cid each employer's own careers page links to; read 2026-12-11).
export const REGIONAL_ADP_BOARDS: (AdpBoard & RegionalBoard & { category?: 'employer' | 'public_sector' })[] = [
  { cid: '2ca14ff3-4ad4-47ec-b192-091bca370182', employer: 'TARC (Transit Authority of River City)', place: LOU, category: 'public_sector', public: true },
  { cid: 'a2fc4820-0674-41f8-829c-55b35a4fe5ee', employer: 'Central Bank', place: LOU },
  { cid: 'e8804b7c-19cf-4247-b8e9-3def3dfb7301', employer: 'Stoll Keenon Ogden', place: LOU },
  { cid: '733d09c0-84e6-4cc6-a899-2248c66b3751', employer: 'Zeon Chemicals', place: LOU },
  { cid: 'd54315ba-0112-426f-98d8-8208c1c7cf6b', employer: 'Hood Container', place: LOU },
  { cid: 'd85ad31e-8369-4536-a491-d0acf1c5972f', employer: 'Creative Realities', place: LOU },
  { cid: '16c73aad-d909-4f4d-8ed3-2548ec1139b9', employer: 'Peoples Bank', place: LOU },
  { cid: '52eef239-6b4b-42ad-837c-7cabc8fb590d', employer: 'Traditional Bank', place: LOU },
  { cid: '11609411-c701-42ea-9d7e-101b41241efa', employer: 'Liberty Federal Credit Union', place: LOU },
  { cid: '8afa370b-4b0a-4b16-b342-33da8df5c89e', employer: 'South Central Bank', place: LOU },
  { cid: '7a358090-87fa-4b88-894c-c8241573392d', employer: 'American Lung Association', place: LOU },
  { cid: '5be8856c-31cf-42ba-be10-ce0c3f6e0c3d', employer: 'C2 Strategic Communications', place: LOU },
  { cid: '1435cf22-2afa-4fd7-819b-e555e9015adf', ccId: '9201340677834_2', employer: 'Cambria Hotel Louisville Downtown-Whiskey Row', place: LOU },
  { cid: 'dd96f22c-c5ff-4269-8be6-d267c05875a7', employer: 'Grade A Auto Parts', place: LOU },
  { cid: '4e06dc38-f591-48c6-9e79-ba9fb5865fd1', employer: "Jeff Ruby's Steakhouse", place: LOU },
  { cid: '352166a0-9488-49e6-a66b-6767a5db45a3', employer: 'Korrect Optical', place: LOU },
  { cid: '441ca0ab-91a8-4ac4-b299-29a4e1e539d4', employer: 'Louisville Apartment Association', place: LOU },
  { cid: '8c6702bc-5a45-465e-ae8f-8859cd7ae6de', employer: 'Louisville Kings (UFL)', place: LOU },
]

// NEOGOV (governmentjobs.com) by agency page, read by the GitHub NEOGOV relay (regional-ats-core.ts, scripts/neogov-relay): the
// site does not answer this app's servers. Slugs checked 2026-12-29: louisvilleky (Louisville Metro Government, 39 jobs) and
// louisvillemsd (Metropolitan Sewer District, 4 jobs). The Jefferson County Attorney posts through NEOGOV's paid job board
// (employer.governmentjobs.com), with no agency page, so it is not read. Louisville Water, TARC, the PVA, the County Clerk and
// the outer counties' and cities' governments have no NEOGOV page. A job outside the region's towns is left out by neogovPlace.
export const REGIONAL_NEOGOV_AGENCY_BOARDS: (NeogovAgencyBoard & RegionalBoard)[] = [
  { agency: 'louisvilleky', employer: 'Louisville Metro Government', place: LOU, public: true },
  { agency: 'louisvillemsd', employer: 'Louisville Metropolitan Sewer District', place: LOU, public: true },
]
// NEOGOV's place search (50 miles around Louisville) is no longer read for Louisville (2026-12-29): the agency boards above carry
// the same employers under their own names, and the search, like every governmentjobs.com page, does not answer this app's
// servers. The other metros still list theirs (metro-boards.ts).
export const REGIONAL_NEOGOV_BOARDS: (NeogovPlaceBoard & RegionalBoard)[] = []

/**
 * A NEOGOV job's region town: the town its location names, or Louisville for a Louisville ZIP code (402xx), which is how
 * Louisville Metro's jobs give their place ("KY 40202, KY").
 */
export function neogovPlace(location: string): { city: string; state: 'KY' | 'IN' } | null {
  return regionPlace(location) ?? (/\bKY\b/i.test(location) && /\b402\d\d\b/.test(location) ? { city: 'Louisville', state: 'KY' } : null)
}

export const REGIONAL_BAMBOOHR_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'malonesolutions', employer: 'Malone Solutions', place: LOU },
  { slug: 'idainc', employer: 'ID&A, Inc.', place: LOU },
  { slug: 'solidlight', employer: 'Solid Light', place: LOU },
  { slug: 'cityofjeff', employer: 'City of Jeffersonville', place: 'Jeffersonville, IN', category: 'public_sector', public: true },
]

// Small employers on Workable, JazzHR and isolved Hire (ApplicantPro), found from their own careers pages (2026-12-21).
export const REGIONAL_WORKABLE_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'ohm-advisors', employer: 'OHM Advisors', place: LOU },
  { slug: 'dean-dorton', employer: 'Dean Dorton', place: LOU },
]
export const REGIONAL_JAZZHR_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'boyshaven', employer: 'Boys & Girls Haven', place: LOU },
  { slug: 'akebonobrakecorporation', employer: 'Akebono Brake', place: 'Elizabethtown, KY' },
]
export const REGIONAL_ISOLVED_BOARDS: (IsolvedBoard & RegionalBoard)[] = [
  { host: 'hchin.applicantpro.com', employer: 'Harrison County Hospital', place: 'Corydon, IN' },
  { host: 'kycad.applicantpro.com', employer: 'Kentucky College of Art and Design', place: LOU },
  // Southern Indiana public employers on isolved's ApplicantPool sites (2026-12-21).
  { host: 'clarkgov.applicantpool.com', employer: 'Clark County, Indiana', place: 'Jeffersonville, IN', category: 'public_sector', public: true },
  { host: 'cityofnewalbany.applicantpool.com', employer: 'City of New Albany', place: 'New Albany, IN', category: 'public_sector', public: true },
]
// SmartRecruiters (read through the public postings API, kept to the region's towns).
export const REGIONAL_SMARTRECRUITERS_BOARDS: (RegionalBoard & { token: string })[] = [
  { token: 'Eurofins', employer: 'Eurofins', place: LOU },
]
// Jobvite: Samtec's headquarters and plants in New Albany.
export const REGIONAL_JOBVITE_BOARDS: (SlugBoard & RegionalBoard)[] = [
  { slug: 'samtec', employer: 'Samtec', place: 'New Albany, IN' },
]
