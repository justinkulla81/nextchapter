/**
 * Checks a layoff story must pass before the news check files it (2026-12-09).
 *
 * On 2026-12-01 the check filed "Amazon, 14,000 jobs" from a WION story published 2026-04-08 about a rumoured cut that
 * Amazon called "false and not based in fact". The feed dated the story 2026-11-26 (the day it was re-indexed), the
 * headline said "rumours", and the 14,000 was Amazon's real October 2025 cut, already on file. The row was alerted and
 * published before a person dismissed it. Three checks, one for each way it got through:
 *
 * - the article's own date, read from its address, beats the date the feed gives it, and a story older than the
 *   coverage window is not news (articleDate, isStaleArticle);
 * - a story that reports a rumour or a denial is not a layoff (readRumorOrDenial);
 * - the same employer with the same headcount already on file, at any date, is an old cut reported again (findRepeat).
 */
import { sameEmployer } from './news-headline'

const DAY_MS = 86_400_000

/** Days back a story may be published and still be filed: the same week the news check triangulates over. */
export const MAX_ARTICLE_AGE_DAYS = 7

/** Earliest and latest dates a number in an address may be read as: older is a counter, not a date. */
const EARLIEST = Date.UTC(2015, 0, 1)

function plausible(ms: number, now: number): Date | null {
  return ms >= EARLIEST && ms <= now + DAY_MS ? new Date(ms) : null
}

function ymd(y: string, m: string, d: string, now: number): Date | null {
  const year = Number(y), month = Number(m), day = Number(d)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const ms = Date.UTC(year, month - 1, day)
  const date = new Date(ms)
  return date.getUTCDate() === day ? plausible(ms, now) : null
}

/**
 * The publish date an article's own address carries, when it carries one: a millisecond or second timestamp at the
 * end of the path (WION's "...-rumours-1775656661914"), or a date in the path ("/2026/12/04/", "/2026-12-01/",
 * "/20261201/"). A Google News link is an opaque redirect, so it never yields one.
 */
export function articleDateFromUrl(url: string, now = Date.now()): Date | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.hostname === 'news.google.com' || u.hostname.endsWith('.msn.com') || u.hostname === 'www.msn.com') return null
  const path = u.pathname
  const ms = path.match(/(?:^|[^\d])(\d{13})(?:\.\w+)?\/?$/)
  if (ms) {
    const d = plausible(Number(ms[1]), now)
    if (d) return d
  }
  const secs = path.match(/[-_/](\d{10})(?:\.\w+)?\/?$/)
  if (secs) {
    const d = plausible(Number(secs[1]) * 1000, now)
    if (d) return d
  }
  const slashed = path.match(/\/(20\d{2})\/(\d{1,2})\/(\d{1,2})(?:\/|$)/)
  if (slashed) {
    const d = ymd(slashed[1], slashed[2], slashed[3], now)
    if (d) return d
  }
  const dashed = path.match(/(?:^|[/_-])(20\d{2})-(\d{2})-(\d{2})(?:[/_-]|$)/)
  if (dashed) {
    const d = ymd(dashed[1], dashed[2], dashed[3], now)
    if (d) return d
  }
  const compact = path.match(/\/(20\d{2})(\d{2})(\d{2})\//)
  if (compact) {
    const d = ymd(compact[1], compact[2], compact[3], now)
    if (d) return d
  }
  return null
}

/**
 * When the article was published. A feed's date can be the day the story was re-indexed, months after it ran; the
 * address's own date is the publisher's. So the address wins when it is the earlier of the two by more than a day
 * (time zones and late edits stay with the feed), and fills in when the feed gave none.
 */
export function articleDate(a: { url: string; publishedAt: Date | null }, now = Date.now()): Date | null {
  const own = articleDateFromUrl(a.url, now)
  if (!a.publishedAt) return own
  if (own && a.publishedAt.getTime() - own.getTime() > DAY_MS) return own
  return a.publishedAt
}

/** Published before the coverage window: an old story found again is not a new layoff. Undated is not stale. */
export function isStaleArticle(published: Date | null, now = Date.now(), days = MAX_ARTICLE_AGE_DAYS): boolean {
  return published != null && now - published.getTime() > days * DAY_MS
}

/** A company denying a cut, or saying a report of one is untrue. */
const DENIAL = /\b(?:den(?:y|ies|ied|ying)|refut(?:e|es|ed|ing)|debunk\w*|dismiss(?:es|ed)? (?:the )?(?:reports?|rumou?rs?|claims?)|false|fake|hoax|untrue|not true|baseless|unfounded|not based in fact|no plans? to (?:cut|lay off|reduce|shut down|wind down|close))\b/i
/** A cut that is talked about but not announced. */
const RUMOR = /\b(?:rumou?r(?:s|ed)?|speculat\w*|viral (?:post|claims?|reports?)|unconfirmed|fact[- ]check\w*)\b/i
/** A headline asked as a question ("Is Amazon cutting 14,000 jobs?"): a story about whether a cut is happening, not that it is. */
const QUESTION = /^(?:is|are|will|does|did|could|has|have|was|were)\s+\S[^?]*\?/i

/**
 * Whether a headline (or a headline and its lead) reports a denial or a rumour rather than a layoff. Hedged but real
 * announcements ("could cut hundreds as company reshapes", "plans to cut") are not rumours: only the words above count.
 */
export function readRumorOrDenial(...texts: (string | null | undefined)[]): 'denial' | 'rumor' | null {
  const text = texts.filter(Boolean).join(' \n ')
  if (!text) return null
  if (DENIAL.test(text)) return 'denial'
  if (RUMOR.test(text)) return 'rumor'
  if (texts[0] && QUESTION.test(texts[0].trim())) return 'rumor'
  return null
}

export interface OnFileNotice {
  id: string
  normalizedEmployer: string
  companyId: string | null
  employees: number | null
}

/**
 * A notice already on file, at any date, for the same employer (by name or matched company) with the same headcount:
 * the cut being reported is that one again. Dismissed notices count too: a row a person threw out must not come back.
 */
export function findRepeat(
  onFile: OnFileNotice[], l: { keys: string[]; companyId?: string | null; employees: number | null },
): OnFileNotice | null {
  if (l.employees == null) return null
  return onFile.find((n) => n.employees === l.employees
    && ((l.companyId != null && n.companyId === l.companyId) || l.keys.some((k) => !!k && sameEmployer(n.normalizedEmployer, k)))) ?? null
}
