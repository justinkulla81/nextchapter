import { judge, YEAR_MS, type FeedPosting, type Verdict } from '@/lib/jobs/gov-feed-core'
import { worthFetching } from '@/lib/jobs/gov-workday-core'
import { cleanJobLocation, screenImportedJob } from '@/lib/jobs/import-screen'
import { isUsLocation } from '@/lib/jobs/us-location'
import { regionPlace } from '@/lib/jobs/regional-employer-boards'
import { isInternshipJob } from '@/lib/jobs/work-type'

// The regional employer feed's screen (owner approved 2026-12-10, for the Louisville region only). The import screen
// leaves out clinical practitioners (nurses, physicians, therapists, pharmacists, social workers, technologists) and some
// professional titles it does not recognise ("Banking Officer", "Facilities Engineer", "Finance Supervisor"). Census
// white-collar groups 1 and 2 include them, and they are most of the region's hospital and plant openings. Here a
// full-time job with one of those titles is let in at a fixed level; part-time, PRN, temporary, student and assistant,
// aide or technician roles stay out, and so does everything the import screen and the frontline list leave out for other
// reasons. Teachers and faculty were added on 2026-12-11 (a bachelor's or more is the entry requirement). The statewide and
// national feeds (KEPS, NEOGOV, USAJOBS) apply it to a job whose own location is a region town (judgeInRegion). Every other
// feed, and every other region, keeps the import screen as it is. No database access.

// The title rules (NOT_THIS, CLINICAL, PROFESSIONAL, EDUCATION) moved to professional-title-lift.ts on 2026-12-19, when the
// owner approved them for every feed (Phase 1); this region keeps its own judge (full-time only) on top.
export { professionalTitleLevel as regionalTitleLevel } from '@/lib/jobs/professional-title-lift'
import { professionalTitleLevel as regionalTitleLevel } from '@/lib/jobs/professional-title-lift'

// ---- Professional internships and co-ops (owner, 2026-12-21, for the One Louisville board) ----
// The import screen drops every internship. This region keeps an internship or co-op in a degree-track field (business,
// finance, accounting, engineering, IT, data, marketing, HR, legal, healthcare professions and the like), stored with
// employmentType 'internship' at the entry level. Member surfaces never show it (isInternshipJob, notInternshipWhere, the
// public job page rules all drop that type and those titles). Hourly, frontline and clerical "internships", student-worker
// jobs and externships stay out, as do part-time-by-title and summer-camp roles.

// isInternshipJob's title test misses a co-op named last ("Engineer Co-Op", "Accounting Co-op (Spring 2027)"); never the
// cooperative-marketing jobs ("Co-op Marketing Manager", "Co-op Advertising Specialist").
const TRAILING_COOP = /\bco-?op\b\s*($|[-–—(|,:/]|\d{4}\b|(student|term|position|program|rotation)\b)/i
const COOP_BUSINESS = /\bco-?op\s+(marketing|advertising|fund|funds|program manager|analyst|manager|specialist|coordinator|accounts?)\b/i

/** A degree-track field the internship is in. */
const INTERN_FIELD = new RegExp(String.raw`\b(` + [
  'business', 'finance', 'financial', 'accounting', 'accountant', 'audit\w*', 'tax', 'treasury', 'actuar\w*', 'econom\w*', 'banking', 'investment\w*',
  'credit', 'risk', 'underwriting', 'insurance', 'wealth', 'fp&a', 'strategy', 'strategic', 'consulting', 'analyst', 'analytics', 'analysis',
  'data', 'statistic\w*', 'research', 'engineer\w*', 'software', 'developer', 'development', 'programming', 'it', 'technology', 'information technology',
  'information systems', 'computer', 'cyber\s?security', 'cyber', 'information security', 'network', 'cloud', 'devops', 'web', 'digital', 'ux', 'ui',
  'product', 'design', 'designer', 'graphic', 'marketing', 'brand', 'communications?', 'public relations', 'pr', 'media', 'content', 'social media',
  'journalism', 'hr', 'human resources', 'people', 'talent', 'recruit\w*', 'compensation', 'benefits', 'legal', 'law', 'paralegal', 'policy',
  'compliance', 'regulatory', 'government relations', 'public affairs', 'supply chain', 'logistics', 'procurement', 'purchasing', 'sourcing',
  'operations', 'project', 'program management', 'quality', 'manufacturing', 'process', 'industrial', 'mechanical', 'electrical', 'civil',
  'chemical', 'environmental', 'sustainability', 'energy', 'safety', 'ehs', 'architecture', 'architectural', 'planning', 'urban', 'gis',
  'science', 'scientist', 'chemistry', 'biology', 'laboratory research', 'r&d', 'pharmacy', 'pharmacist', 'pharmd', 'nursing', 'nurse', 'clinical',
  'physical therapy', 'occupational therapy', 'respiratory therapy', 'casualty', 'dietetic\w*', 'public health', 'health administration', 'healthcare administration',
  'health informatics', 'informatics', 'epidemiolog\w*', 'social work', 'counseling', 'psychology', 'sales operations', 'business development',
  'corporate', 'commercial', 'real estate', 'construction management', 'estimating', 'facilities management', 'grants?', 'nonprofit',
].join('|') + String.raw`)\b`, 'i')

/** Hourly, frontline, clerical and student-worker roles that call themselves internships; never a degree-track one. */
const INTERN_VETO = new RegExp(String.raw`\b(` + [
  'student workers?', 'work[- ]study', 'extern', 'externship', 'student nurse', 'nurse extern', 'aide', 'assistant', 'clerk', 'clerical', 'receptionist',
  'front desk', 'office support', 'data entry', 'mailroom', 'file clerk', 'cashier', 'retail', 'store', 'sales associate', 'warehouse', 'driver',
  'delivery', 'food', 'kitchen', 'cook', 'server', 'barista', 'custodial', 'custodian', 'janitor\w*', 'housekeep\w*', 'maintenance', 'grounds',
  'landscap\w*', 'lawn', 'golf', 'lifeguard', 'camp', 'counselor-in-training', 'recreation', 'youth', 'child ?care', 'daycare', 'farm',
  'laborers?', 'general labor', 'production worker', 'line worker', 'assembly', 'operator', 'technician', 'tech', 'patient care', 'cna', 'caregiver', 'valet',
  'parking', 'security officer', 'guard', 'brand ambassador', 'ambassador', 'canvass\w*', 'tour guide', 'event staff', 'hourly', 'seasonal',
  'part[- ]time', 'temporary', 'temp', 'volunteer', 'unpaid', 'tutor', 'high school',
].join('|') + String.raw`)\b`, 'i')

/** A professional internship or co-op this region keeps (title only, so it can decide what is worth fetching). */
export function regionalInternship(title: string): boolean {
  const intern = isInternshipJob({ title }) || (TRAILING_COOP.test(title) && !COOP_BUSINESS.test(title))
  return intern && !INTERN_VETO.test(title) && INTERN_FIELD.test(title)
}

/** The level a kept internship is stored at: the board's lowest (entry-level professional). */
export const INTERNSHIP_LEVEL = 'ENTRY_IC'

/** Titles worth fetching for a private employer's board: the import screen's, plus the titles this screen lets in. */
export const regionalWorthPrivate = (title: string): boolean => screenImportedJob(title, 'United States').keep || regionalTitleLevel(title) !== null || regionalInternship(title)

/** For a public body's board: the government feeds' title list (worthFetching), plus the titles this screen lets in. */
export const regionalWorthPublic = (title: string): boolean => worthFetching(title) || regionalTitleLevel(title) !== null || regionalInternship(title)

/** The same, without internships (another metro reusing these adapters). */
export const regionalWorthPrivateNoInterns = (title: string): boolean => screenImportedJob(title, 'United States').keep || regionalTitleLevel(title) !== null
export const regionalWorthPublicNoInterns = (title: string): boolean => worthFetching(title) || regionalTitleLevel(title) !== null

/**
 * The feeds' judge, then this screen for a job the import screen left out: a full-time (not part-time by type) clinical,
 * teaching or misread professional title, or (unless opts.internships is false) a professional internship or co-op,
 * which is kept with employmentType 'internship'.
 */
export function regionalJudge(posting: FeedPosting, now: Date, opts: { internships?: boolean } = {}): Verdict {
  const v = judge(posting, now)
  if (v.keep || v.reason !== 'screen') return v
  const intern = opts.internships !== false && regionalInternship(posting.title)
  const level = intern ? INTERNSHIP_LEVEL : regionalTitleLevel(posting.title)
  if (!level || (!intern && posting.employmentType === 'part_time')) return v
  // judge's other screen rule: the employer field names the job (an unknown employer).
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (norm(posting.employer).includes(norm(posting.title)) || norm(posting.title).includes(norm(posting.employer))) return v
  if (posting.postedAt && now.getTime() - posting.postedAt.getTime() > YEAR_MS) return { keep: false, reason: 'old' }
  const location = cleanJobLocation(posting.location)
  if (!isUsLocation(location)) return v
  return intern ? { keep: true, level, location, employmentType: 'internship' } : { keep: true, level, location }
}

/** The regional judge without internships (another metro reusing these adapters). */
export const regionalJudgeNoInterns = (posting: FeedPosting, now: Date): Verdict => regionalJudge(posting, now, { internships: false })

/**
 * For a statewide or national feed (KEPS, USAJOBS, NEOGOV): this screen for a job located in a region town, the feeds'
 * judge everywhere else. The region is decided from the fetched posting's own location, never from the list alone.
 */
export function judgeInRegion(posting: FeedPosting, now: Date): Verdict {
  return regionPlace(posting.location) ? regionalJudge(posting, now) : judge(posting, now)
}
