// "Where do you post jobs? Paste your careers page link." (owner, 2026-12-21: stop the manual outreach list). Asked once, when an
// employer claims its company page or edits its member profile and we hold no readable job source for it. The link goes to the
// same automatic readers as employer discovery: a board on a job system we read becomes a DiscoveredBoard row (the discovered-board
// feed and the Workday check read it from there); a careers page is read once for links to such a board. No staff step. Pure: the
// link rules, so they are unit-tested; job-source-ask-server.ts fetches and stores.

import { DISCOVERY, type BoardSystem } from '@/lib/jobs/common-crawl-index'
import { FEED_SYSTEMS } from '@/lib/jobs/board-discovery-rules'

export { JOB_SOURCE_PROMPT, JOB_SOURCE_UNREADABLE } from './job-source-copy'
/** The DiscoveredBoard system for the link itself, kept so the employer is asked only once. No reader reads it. */
export const EMPLOYER_LINK_SYSTEM = 'employer_link'
export const MAX_LINK_LENGTH = 500

/** Systems whose boards a reader picks up from DiscoveredBoard: the discovered-board feed's, plus Workday (checked by board discovery). */
const READ_SYSTEMS = new Set<BoardSystem>([...FEED_SYSTEMS, 'workday'])

export interface FoundBoard { id: string; system: BoardSystem; key: string }

/** The board a link names on a job system we read, or null. */
export function boardOfLink(url: string): FoundBoard | null {
  for (const system of Object.keys(DISCOVERY) as BoardSystem[]) {
    if (!READ_SYSTEMS.has(system)) continue
    const key = DISCOVERY[system].key(url)
    if (key) return { id: `${system}:${key}`, system, key }
  }
  return null
}

/** A pasted link, cleaned: an https address, or an error to show next to the field. */
export function cleanJobSourceLink(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const t = raw.trim()
  if (!t) return { ok: false, error: 'Paste the link to the page where your jobs are listed.' }
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`)
  } catch {
    return { ok: false, error: 'That does not look like a link. Paste the address of your careers page, like https://careers.example.com.' }
  }
  // A public web address only: no IP addresses or internal names (the page is fetched from our servers).
  const host = u.hostname.toLowerCase()
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[') || /(^|\.)(localhost|local|internal|lan|home)$/.test(host)) return { ok: false, error: 'Paste the public address of your careers page, like https://careers.example.com.' }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return { ok: false, error: 'That does not look like a link. Paste the address of your careers page, like https://careers.example.com.' }
  const url = u.toString()
  if (url.length > MAX_LINK_LENGTH) return { ok: false, error: 'That link is too long. Paste the address of your careers page itself.' }
  return { ok: true, url }
}

/** The job-system boards a careers page links to ("Apply" and "See our openings" links), at most `max`. */
export function boardsInPage(html: string, max = 5): FoundBoard[] {
  const out = new Map<string, FoundBoard>()
  for (const m of html.matchAll(/(?:href|src|data-url)\s*=\s*["']([^"'\s>]+)["']/gi)) {
    const href = m[1].replace(/&amp;/g, '&')
    if (!/^https?:\/\//i.test(href)) continue
    const b = boardOfLink(href)
    if (b && !out.has(b.id)) out.set(b.id, b)
    if (out.size >= max) break
  }
  return [...out.values()]
}

/** The DiscoveredBoard id that stores the employer's own link (one per employer name). */
export const employerLinkId = (normalizedName: string) => `${EMPLOYER_LINK_SYSTEM}:${normalizedName}`
