// Rules for the Interfolio faculty feed (2026-12-19), kept apart from the feed so they can be tested without the database.
import { classifyLocation } from '@/lib/jobs/us-location'
import { US_STATES as STATE_LIST } from '@/lib/constants/us-states'

/** One university's Interfolio board ("Faculty Search"): its tenant id and the employer name we store. */
export interface InterfolioBoard {
  tenant: number
  employer: string
  /** The campus town ("New Haven, CT"), used when a posting's location names no state ("01", a school name, "New York"). */
  home: string
}

/** One result of `byc-search/<tenant>/public_job_boards`. */
export interface InterfolioResult {
  id?: string | number
  legacy_position_id?: string | number | null
  name?: string
  location?: string | null
  description?: string | null
  qualifications?: string | null
  open_date_raw?: string | null
  close_date_raw?: string | null
  unit_name?: string | null
}

export const INTERFOLIO_PAGE = 25
export const INTERFOLIO_MAX_NEW_PER_RUN = 600
export const INTERFOLIO_BUDGET_MS = 240_000
const HOST = 'https://apply.interfolio.com/'

const US_STATES = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI ' +
  'SC SD TN TX UT VT VA WA WV WI WY PR').split(' '))

/** The public position id: the one in apply.interfolio.com/<id> (the legacy id when the board has one, else the search id). */
export function interfolioPositionId(r: InterfolioResult): string | null {
  const id = r.legacy_position_id ?? r.id
  const s = id == null ? '' : String(id).trim()
  return /^\d+$/.test(s) ? s : null
}

export const interfolioUrl = (positionId: string) => `${HOST}${positionId}`

/** The position id of one of our Interfolio links, or null. */
export function interfolioIdOf(url: string): string | null {
  const m = /^https:\/\/apply\.interfolio\.com\/(\d+)(?:[/?#]|$)/.exec(url)
  return m ? m[1] : null
}

const STATE_BY_NAME = new Map(STATE_LIST.map((s) => [s.name.toLowerCase(), s.code]))

/** The US state of a location ("New Haven, CT", "Dallas, Texas"), or null when it names none. */
export function interfolioState(location: string | null | undefined): string | null {
  const l = (location ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const code = /,\s*([A-Z]{2})$/.exec(l)
  if (code && US_STATES.has(code[1])) return code[1]
  const name = /,\s*([A-Za-z .]+)$/.exec(l)
  return name ? STATE_BY_NAME.get(name[1].trim().toLowerCase()) ?? null : null
}

/**
 * The location and state to store, or null for a job abroad (NYU Abu Dhabi, a London campus). A posting whose location names no
 * state ("01", "New York", a school's name) is at the university's campus.
 */
export function interfolioPlace(location: string | null | undefined, home: string): { location: string; state: string } | null {
  const l = (location ?? '').replace(/\s+/g, ' ').trim()
  if (l && classifyLocation(l) === 'non_us') return null
  const state = interfolioState(l)
  if (state) return { location: l.replace(/\s*\([^)]*\)\s*/g, ' ').trim(), state }
  const homeState = interfolioState(home)
  return homeState ? { location: home, state: homeState } : null
}

/** 'part_time' when the posting says so (and not full-time), else null. */
export function interfolioEmploymentType(title: string, text: string): string | null {
  const head = `${title} ${text.slice(0, 800)}`
  if (/\bpart[- ]?time\b/i.test(head) && !/\bfull[- ]?time\b/i.test(head)) return 'part_time'
  return /\bfull[- ]?time\b/i.test(head) ? 'full_time' : null
}

/** A date from a `YYYY-MM-DD` field, or null. */
export function interfolioDate(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? null : d
}
