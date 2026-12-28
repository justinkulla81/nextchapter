// Rules for the AppliTrack (Frontline) feed (2026-12-20), kept apart from the feed so they can be tested without the database.
import { decodeEntities, htmlToText } from '@/lib/jobs/gov-feed-core'

/** One district's AppliTrack site (`www.applitrack.com/<slug>/onlineapp`). */
export interface AppliTrackDistrict {
  slug: string
  employer: string
  /** The district's town ("Appleton, WI"): AppliTrack's location is the building ("Districtwide (PK-12)"), so the job's place is this. */
  home: string
}

/** One posting from the district's full list. */
export interface AppliTrackPosting {
  id: string
  title: string
  positionType: string
  postedAt: Date | null
  closesAt: Date | null
  building: string
  description: string
}

export const APPLITRACK_HOST = 'https://www.applitrack.com/'
/** The districts are read in this many groups, one group a run (the cron runs every 4 hours, so each district once a day). */
export const APPLITRACK_GROUPS = 6
export const APPLITRACK_MAX_NEW_PER_RUN = 1000
export const APPLITRACK_BUDGET_MS = 240_000

export function appliTrackListUrl(slug: string): string {
  return `${APPLITRACK_HOST}${slug}/onlineapp/jobpostings/Output.asp?all=1`
}

/** The public job page: the address the crawler already stores, so rows match whoever found them first. */
export function appliTrackJobUrl(slug: string, id: string): string {
  return `${APPLITRACK_HOST}${slug}/onlineapp/default.aspx?AppliTrackJobId=${id}&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1`
}

/** "<slug>#<id>" (slug in lower case: the crawler's rows keep the district's own casing, "Gwinnett"), or null. */
export function appliTrackKeyOf(url: string): string | null {
  const m = /^https:\/\/www\.applitrack\.com\/([^/]+)\/onlineapp\/.*[?&]AppliTrackJobId=(\d+)/i.exec(url)
  return m ? `${m[1].toLowerCase()}#${m[2]}` : null
}

/** The district's group: a stable hash of the slug, so a district stays in one group as the roster grows. */
export function appliTrackGroupOf(slug: string): number {
  let h = 0
  for (const c of slug.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % APPLITRACK_GROUPS
}

function usDate(s: string | undefined): Date | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s ?? '')
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2])))
  return Number.isNaN(d.getTime()) ? null : d
}

/** Output.asp is JavaScript: a run of `document.write('...')` calls whose strings, joined, are the list's HTML. */
export function appliTrackHtml(js: string): string {
  return [...js.matchAll(/document\.write\('((?:\\.|[^'\\])*)'\)/g)].map((m) => m[1].replace(/\\(['"\\/])/g, '$1')).join('')
}

function field(chunk: string, label: string): string {
  const re = new RegExp(`<span class=["']label["']\\s*>${label}:?</span>[\\s\\S]*?<span class=["']normal["']>([\\s\\S]*?)</span>(?:<span class=["']normal["']>([\\s\\S]*?)</span>)?`, 'i')
  const m = re.exec(chunk)
  return m ? decodeEntities([m[1], m[2]].filter(Boolean).join(' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : ''
}

/**
 * Every posting in a district's list. `complete` is false when the list looks cut off (no list container, or a list that ends inside
 * a posting), so the feed never archives from a partial read.
 */
export function parseAppliTrackList(js: string): { postings: AppliTrackPosting[]; complete: boolean } {
  const html = appliTrackHtml(js)
  if (!/AppliTrackListContent/.test(html)) return { postings: [], complete: false }
  const starts = [...html.matchAll(/<ul class=['"]postingsList['"] id=['"]p(\d+)_['"]/g)]
  const postings: AppliTrackPosting[] = []
  for (let i = 0; i < starts.length; i++) {
    const chunk = html.slice(starts[i].index, starts[i + 1]?.index ?? html.length)
    const id = starts[i][1]
    const title = decodeEntities((/<td id=['"]wrapword['"][^>]*>([\s\S]*?)<\/td>/.exec(chunk)?.[1] ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
    if (!title) continue
    const positionType = field(chunk, 'Position Type').replace(/\s*\/\s*/g, ' / ').replace(/ \/ $/, '').trim()
    const desc = /<span id=['"]DescriptionText\d+_['"][^>]*>([\s\S]*)$/.exec(chunk)?.[1] ?? ''
    postings.push({
      id,
      title,
      positionType,
      postedAt: usDate(field(chunk, 'Date Posted')),
      closesAt: usDate(field(chunk, 'Closing Date')),
      building: field(chunk, 'Location'),
      description: htmlToText([positionType ? `<p>Position type: ${positionType}</p>` : '', desc].join('\n')),
    })
  }
  return { postings, complete: true }
}

/** Full-time or part-time when the posting says so (AppliTrack has no field for it). */
export function appliTrackEmploymentType(title: string, description: string): 'full_time' | 'part_time' | null {
  const t = `${title} ${description.slice(0, 1500)}`
  if (/\bpart[- ]time\b|\b0?\.[1-9]\d? fte\b|\b[1-9]\d? ?% fte\b/i.test(t) && !/\bfull[- ]time\b/i.test(title)) return 'part_time'
  if (/\bfull[- ]time\b|\b1\.0 fte\b/i.test(t)) return 'full_time'
  return null
}

/**
 * Postings that are not jobs a job seeker can take: internal-only calls ("Internal Torrington Teachers Only"), substitutes, and
 * stipend roles a staff member adds to their job (coaching, club advisors, co-curricular). The shared screen judges the rest.
 */
export function appliTrackSkip(p: Pick<AppliTrackPosting, 'title' | 'positionType'>): boolean {
  if (/\binternal\b[^)]*\bonly\b|\bcurrent (employees|staff)( only)?\b/i.test(p.title)) return true
  if (/\bsubstitutes?\b|\bsub\b/i.test(p.title) || /\bsubstitute\b/i.test(p.positionType)) return true
  return /\bcoach(es|ing)?\b|co-?curricular|extra-?curricular|\bstipend\b|\badvisor\b.*\b(club|class)\b/i.test(p.positionType)
}
