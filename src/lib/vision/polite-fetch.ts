import 'server-only'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { parseRobots, robotsAllows } from '@/lib/jobs/employer-site-core'

// Fetching other organizations' public pages: the identified NextChapter Research user agent, redirects followed, robots.txt
// read once per host per process and obeyed. Used by the competitor-board search and the employer tracer.

export const POLITE_FETCH_TIMEOUT_MS = 12_000
const MAX_PAGE_BYTES = 1_500_000

/** The page and the address it ended at, or null on an error, a non-200 or (unless anyType) a non-HTML answer. */
export async function fetchPage(url: string, anyType = false): Promise<{ url: string; html: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(POLITE_FETCH_TIMEOUT_MS), headers: { 'User-Agent': USER_AGENT, Accept: anyType ? '*/*' : 'text/html' }, redirect: 'follow' })
    if (!res.ok || (!anyType && !/text\/html/i.test(res.headers.get('content-type') ?? 'text/html'))) return null
    const html = await res.text()
    return { url: res.url || url, html: html.slice(0, MAX_PAGE_BYTES) }
  } catch {
    return null
  }
}

const robotsCache = new Map<string, ReturnType<typeof parseRobots>>()
/** Whether the host's robots.txt lets us read this address (a missing robots.txt allows everything). */
export async function robotsAllowed(url: string): Promise<boolean> {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (!robotsCache.has(u.host)) {
    if (robotsCache.size > 5_000) robotsCache.clear()
    const r = await fetchPage(`${u.protocol}//${u.host}/robots.txt`, true)
    robotsCache.set(u.host, parseRobots(r?.html ?? ''))
  }
  return robotsAllows(robotsCache.get(u.host)!, u.pathname || '/')
}
