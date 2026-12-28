import { judge, YEAR_MS, type FeedPosting, type Verdict } from '@/lib/jobs/gov-feed-core'
import { worthFetching } from '@/lib/jobs/gov-workday-core'
import { cleanJobLocation, screenImportedJob } from '@/lib/jobs/import-screen'
import { isUsLocation } from '@/lib/jobs/us-location'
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

// The title rules (NOT_THIS, CLINICAL, PROFESSIONAL, EDUCATION) moved to professional-title-lift.ts on 2026-12-19, when the
// owner approved them for every feed (Phase 1); this region keeps its own judge (full-time only) on top.
export { professionalTitleLevel as regionalTitleLevel } from '@/lib/jobs/professional-title-lift'
import { professionalTitleLevel as regionalTitleLevel } from '@/lib/jobs/professional-title-lift'

// ---- Professional internships and co-ops ----
// The rule moved to src/lib/internships/professional.ts on 2026-12-21, when the owner made internships a journey of the core
// product: every feed keeps a professional internship now (the national import too), not only this region.
export { professionalInternship as regionalInternship, INTERNSHIP_LEVEL } from '@/lib/internships/professional'
import { professionalInternship as regionalInternship, INTERNSHIP_LEVEL } from '@/lib/internships/professional'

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
