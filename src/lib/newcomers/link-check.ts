// Newcomer welcome: is each published item's link still there? (owner, 2026-12-21: keep the incentives list fresh without staff
// work). A weekly job (newcomer-link-check, in bundle-sunday) asks, once a month per item, each published item's url once, with a short timeout and our
// normal user agent, after reading the site's robots.txt. Pure: the verdicts, so they are unit-tested; link-check-server.ts fetches
// and stores.
//
// - 404 or 410, or a host that does not exist (DNS): "Link may be broken", a to-do on the organization's list.
// - 5xx: broken only when it is the second month running; one bad month is a blip.
// - robots.txt says no, 401/403/429, or a bot check: "Check by hand". We never try to get around a block, and it is not an error.
// - Anything else that answers (2xx, 3xx): fine.
// Nothing is ever unpublished automatically: staff decide.

export type LinkVerdict = 'ok' | 'broken' | 'server_error' | 'check_by_hand'

/** What is kept per item: the day it was checked, the verdict, and how many months running it answered 5xx. */
export interface LinkCheck { on: string; v: LinkVerdict; n?: number }
export type LinkChecks = Record<string, LinkCheck>

/** Where the results live: Institution.enabledFeatures.newcomerLinkChecks, keyed by NewcomerResource id. */
export const LINK_CHECKS_KEY = 'newcomerLinkChecks'

export const LINK_TIMEOUT_MS = 8_000
/** Months running a link must answer 5xx before it is called broken. */
export const SERVER_ERROR_RUNS = 2

/** What one request came back with. */
export type Probe =
  | { kind: 'status'; status: number; botCheck?: boolean }
  | { kind: 'dns' }
  | { kind: 'robots' }
  | { kind: 'network' }

/** A bot check (Cloudflare, Akamai, DataDome and the like) looks like a 403/503 with the vendor's marker: never a broken link. */
export function looksLikeBotCheck(headers: { get(name: string): string | null }): boolean {
  if (headers.get('cf-mitigated')) return true
  const server = (headers.get('server') ?? '').toLowerCase()
  return (/cloudflare/.test(server) && headers.get('cf-ray') !== null) || /akamaighost|datadome|imperva|incapsula|sucuri/.test(server)
    || !!headers.get('x-datadome') || !!headers.get('x-sucuri-id')
}

/** The verdict for this month's probe, given last month's check (for the 5xx run count). */
export function judgeLink(p: Probe, prev: LinkCheck | undefined): { v: LinkVerdict; n?: number } {
  if (p.kind === 'robots') return { v: 'check_by_hand' }
  if (p.kind === 'dns') return { v: 'broken' }
  if (p.kind === 'network') return { v: 'check_by_hand' } // a timeout or a refused connection: not proof it is gone
  if (p.botCheck) return { v: 'check_by_hand' }
  const s = p.status
  if (s === 404 || s === 410) return { v: 'broken' }
  if (s === 401 || s === 403 || s === 429) return { v: 'check_by_hand' }
  if (s >= 500) {
    const n = (prev && (prev.v === 'server_error' || prev.v === 'broken') ? prev.n ?? 0 : 0) + 1
    return n >= SERVER_ERROR_RUNS ? { v: 'broken', n } : { v: 'server_error', n }
  }
  return { v: 'ok' }
}

/** A HEAD the site refuses (405, 501, or 403/400 from some servers) is asked again as a GET before judging. */
export const retryAsGet = (status: number) => status === 405 || status === 501 || status === 400 || status === 403

/** The line staff see under an item. */
export function linkCheckLine(c: LinkCheck | undefined): string | null {
  if (!c) return null
  const day = new Date(`${c.on}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  if (c.v === 'broken') return `Link may be broken (last checked ${day})`
  if (c.v === 'check_by_hand') return `Last checked ${day}: the site does not allow automatic checks, so check it by hand`
  return `Last checked ${day}`
}

/** The organization's to-do for a broken link, in the { title, why, href } shape of the other to-dos. */
export function brokenLinkTodo(item: { id: string; title: string }, c: LinkCheck, href: string) {
  return { id: item.id, title: `Link may be broken: ${item.title}`, why: `Its page did not answer when we checked on ${c.on}. Check it, fix the link or hide the item.`, href }
}

/** The stored checks, cleaned (anything malformed is dropped). */
export function readLinkChecks(enabledFeatures: unknown): LinkChecks {
  const raw = (enabledFeatures as Record<string, unknown> | null | undefined)?.[LINK_CHECKS_KEY]
  if (!raw || typeof raw !== 'object') return {}
  const out: LinkChecks = {}
  for (const [id, c] of Object.entries(raw as Record<string, unknown>)) {
    const x = c as Partial<LinkCheck> | null
    if (x && typeof x.on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.on) && (x.v === 'ok' || x.v === 'broken' || x.v === 'server_error' || x.v === 'check_by_hand')) {
      out[id] = { on: x.on, v: x.v, ...(typeof x.n === 'number' ? { n: x.n } : {}) }
    }
  }
  return out
}

/** Days between checks of one link: the weekly job asks only links last checked longer ago than this, so each is asked monthly. */
export const RECHECK_DAYS = 25

/** Whether an item is due for its monthly check. */
export const linkDue = (c: LinkCheck | undefined, now: Date) => !c || now.getTime() - new Date(`${c.on}T00:00:00Z`).getTime() >= RECHECK_DAYS * 86_400_000
