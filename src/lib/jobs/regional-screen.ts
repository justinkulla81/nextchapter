import { judge, YEAR_MS, type FeedPosting, type SkipReason } from '@/lib/jobs/gov-feed-core'
import { worthFetching } from '@/lib/jobs/gov-workday-core'
import { cleanJobLocation, screenImportedJob } from '@/lib/jobs/import-screen'
import { isUsLocation } from '@/lib/jobs/us-location'
import { FRONTLINE } from '@/lib/jobs/job-seniority-rules.generated'
import { regionPlace } from '@/lib/jobs/regional-employer-boards'

// The regional employer feed's screen (owner approved 2026-12-10, for the Louisville region only). The import screen
// leaves out clinical practitioners (nurses, physicians, therapists, pharmacists, social workers, technologists) and some
// professional titles it does not recognise ("Banking Officer", "Facilities Engineer", "Finance Supervisor"). Census
// white-collar groups 1 and 2 include them, and they are most of the region's hospital and plant openings. Here a
// full-time job with one of those titles is let in at a fixed level; part-time, PRN, temporary, student and assistant,
// aide or technician roles stay out, and so does everything the import screen and the frontline list leave out for other
// reasons. Teachers and faculty were added on 2026-12-11 (a bachelor's or more is the entry requirement). The statewide and
// national feeds (KEPS, NEOGOV, USAJOBS) apply it to a job whose own location is a region town (judgeInRegion). Every other
// feed, and every other region, keeps the import screen as it is. No database access.

/** Never let in by this screen: not full-time, a trainee, or a support role. */
const NOT_THIS = new RegExp(String.raw`\b(part[- ]?time|prn|per diem|pool|float pool|temporary|temp|seasonal|weekend|on[- ]?call|contingent|casual|intern|internship|substitute|adjunct|visiting|extern|externship|student|resident|residency|fellow|fellowship|trainee|apprentice|co-?op|volunteer|assistant|asst|aide|tech|technician|lpn|licensed practical|cna|nursing assistant|patient care|sitter|unit secretary|clerk|scheduler|receptionist|coordinator|representative|associate|cashier|driver|operator|security officer|public safety|police (officer|recruit|lateral\w*|cadet|sergeant|lieutenant|captain)|custodian|housekeep\w*|cook|server|crew|team member|shift lead\w*|store|restaurant|kitchen|warehouse|maintenance)\b`, 'i')

// Clinical and behavioral-health practitioners, with the level stored for each.
const CLINICAL: { re: RegExp; level: string }[] = [
  { re: /\b(physician|hospitalist|nocturnist|psychiatrist|surgeon|anesthesiologist|radiologist|pathologist|cardiologist|oncologist|neurologist|pediatrician|obstetrician|gynecologist|intensivist|internist|crna|nurse anesthetist|nurse practitioner|aprn|np|physician assistant|pa-c|psychologist|pharmacist|dentist|optometrist|audiologist)\b/i, level: 'MID_IC' },
  { re: /\b(rn|registered nurse|nurse|nursing (supervisor|director|manager|educator))\b/i, level: 'EARLY_IC' },
  { re: /\b(physical|occupational|speech|respiratory|behavioral|mental health|family|marriage|music|recreational|art) therapist\b|\b(therapist|social worker|lcsw|csw|lpcc?|counselor|clinician|dietitian|nutritionist|technologist|sonographer|dosimetrist|perfusionist|chaplain|case manager|care manager|psychometrist|genetic counselor)\b/i, level: 'EARLY_IC' },
]

// Professional titles the import screen misreads, with the level for each: the job is a professional one whatever the
// screen's rung says (a bank's officer title, a plant's engineer, a finance or engineering supervisor).
const PROFESSIONAL: { re: RegExp; level: string }[] = [
  { re: /\b(senior|sr\.?|lead|principal)\b.*\b(engineer\w*|analyst|accountant|scientist|architect|developer)\b/i, level: 'SENIOR_IC' },
  { re: /\b(finance|financial|accounting|engineering|quality|it|information technology|hr|human resources|payroll|procurement|purchasing|logistics|supply chain|mp&l|materials? (planning|management)|program|project|controls|cycle check|launch|safety|ehs|environmental health)\b.*\b(supervisor|manager|lead)\b/i, level: 'MANAGER' },
  { re: /\b(supervisor|manager)\b.*\b(finance|accounting|engineering|quality|procurement|purchasing|logistics|supply chain)\b/i, level: 'MANAGER' },
  { re: /\b(banking|loan|lending|credit|trust|compliance|finance|financial|business banking|private banking|wealth|investment) officer\b/i, level: 'EARLY_IC' },
  { re: /\b(engineer\w*|engineering specialist|quality engineering specialist|analyst|accountant|auditor|underwriter|actuary|planner|buyer|scientist|architect|developer|programmer|attorney|paralegal|reporter|editor|producer|wealth management advisor|financial advisor|commercial lender)\b/i, level: 'EARLY_IC' },
]

// Teachers and faculty (added 2026-12-11, same scope): a classroom teacher's or a professor's job asks for a bachelor's or
// more. Substitute, adjunct, visiting, assistant (teacher's), aide and part-time roles stay out by NOT_THIS; "assistant
// professor" and "associate professor" are faculty ranks, so those two words are read as the rank, not a support role.
const EDUCATION: { re: RegExp; level: string }[] = [
  { re: /\b(professor|faculty)\b/i, level: 'MID_IC' },
  { re: /\b(teacher|lecturer|instructor|librarian|media specialist|school counselor|guidance counselor|interventionist|(instructional|implementation|academic|literacy|math|reading) coach|reading specialist|speech[- ]language pathologist|school psychologist)\b/i, level: 'EARLY_IC' },
  // A district's own wording for a teaching vacancy ("Elementary Position for 2026-27", "Social Studies Position").
  { re: /\b(elementary|primary|middle school|high school|social studies|science|math\w*|english|ela|history|art|music|spanish|french|special education|ece)\b.*\bposition\b/i, level: 'EARLY_IC' },
]

/** Instructors and teachers whose job asks for no degree: a sport, a vehicle, a skill course, child care. */
const NOT_CLASSROOM = /\b(fitness|swim\w*|driving|driver|cdl|aerobics|yoga|zumba|pilates|dance|golf|tennis|ski|lifeguard|firearms?|cpr|first aid|flight|cycling|spin|martial|karate|child ?care|daycare|day care|infant|toddler|head start|camp)\b/i

/** The level this screen lets a title in at, or null when it does not (the import screen still decides those). */
export function regionalTitleLevel(title: string): string | null {
  const t = title
    .replace(/\s+/g, ' ')
    .replace(/\bfull[- ]?time (and|or|\/) part[- ]?time\b/gi, 'full-time')
    .trim()
  // A faculty rank names the job, not a support role: read the rank as "professor".
  const ranked = t.replace(/\b(assistant|associate)( clinical| teaching| research)? professor\b/gi, 'professor')
  if (NOT_THIS.test(ranked) || FRONTLINE.test(ranked.toLowerCase())) return null
  for (const { re, level } of [...CLINICAL, ...PROFESSIONAL]) if (re.test(ranked)) return level
  if (NOT_CLASSROOM.test(ranked)) return null
  for (const { re, level } of EDUCATION) if (re.test(ranked)) return level
  return null
}

/** Titles worth fetching for a private employer's board: the import screen's, plus the titles this screen lets in. */
export const regionalWorthPrivate = (title: string): boolean => screenImportedJob(title, 'United States').keep || regionalTitleLevel(title) !== null

/** For a public body's board: the government feeds' title list (worthFetching), plus the titles this screen lets in. */
export const regionalWorthPublic = (title: string): boolean => worthFetching(title) || regionalTitleLevel(title) !== null

/** The feeds' judge, then this screen for a job the import screen left out: full-time (not part-time by type) only. */
export function regionalJudge(posting: FeedPosting, now: Date): { keep: true; level: string; location: string | null } | { keep: false; reason: SkipReason } {
  const v = judge(posting, now)
  if (v.keep || v.reason !== 'screen') return v
  const level = regionalTitleLevel(posting.title)
  if (!level || posting.employmentType === 'part_time') return v
  // judge's other screen rule: the employer field names the job (an unknown employer).
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (norm(posting.employer).includes(norm(posting.title)) || norm(posting.title).includes(norm(posting.employer))) return v
  if (posting.postedAt && now.getTime() - posting.postedAt.getTime() > YEAR_MS) return { keep: false, reason: 'old' }
  const location = cleanJobLocation(posting.location)
  if (!isUsLocation(location)) return v
  return { keep: true, level, location }
}

/**
 * For a statewide or national feed (KEPS, USAJOBS, NEOGOV): this screen for a job located in a region town, the feeds'
 * judge everywhere else. The region is decided from the fetched posting's own location, never from the list alone.
 */
export function judgeInRegion(posting: FeedPosting, now: Date): ReturnType<typeof regionalJudge> {
  return regionPlace(posting.location) ? regionalJudge(posting, now) : judge(posting, now)
}
