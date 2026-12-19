// Pure parts of the competitor board search (competitor-board-discovery.ts): telling which software a page runs on and which
// links on an organization's website could be its job board. Tested without the network.
import { identifyJobSystem, type BoardPlatform } from './competitor-boards-core'

/** The software a job board page runs on, from the assets and scripts each platform's pages load. */
export function detectBoardPlatform(html: string): BoardPlatform | null {
  if (/\/\/cdn(?:-customers)?\.getro\.com\//i.test(html)) return 'GETRO'
  if (/\/\/assets\.cavuno\.com\/|\/\/cavuno\.com\/\?ref=/i.test(html)) return 'CAVUNO'
  if (/app\.jboard\.io|window\.\$jBoard\b|jboard-tenant\./i.test(html)) return 'JBOARD'
  return null
}

/** A website's host without www., the key a site is checked under. */
export function siteHost(url: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`)
    return u.hostname.toLowerCase().replace(/^www\./, '') || null
  } catch {
    return null
  }
}

const JOBISH_HOST = /^(?:jobs?|careers?|talent|work|hiring|opportunit(?:y|ies))[.-]|(?:jobs|careers|talent)\b/i
const MAX_CANDIDATES = 6

/**
 * The addresses that could be an organization's job board, best first: links on its home page to a getro.com board or to a
 * jobs-, careers- or talent- host, then the usual guesses (jobs.<site>, careers.<site>). Hosts that belong to an employer job
 * system or an aggregator (Workday, Indeed, LinkedIn and the like) are not boards and are left out.
 */
export function candidateBoardUrls(homeHtml: string, siteUrl: string): string[] {
  const site = siteHost(siteUrl)
  if (!site) return []
  const out: string[] = []
  const add = (host: string) => {
    const root = `https://${host}`
    if (host !== site && host !== `www.${site}` && !out.includes(root)) out.push(root)
  }
  for (const m of homeHtml.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    let u: URL
    try { u = new URL(m[1], `https://${site}/`) } catch { continue }
    if (!/^https?:$/.test(u.protocol)) continue
    const host = u.hostname.toLowerCase()
    if (/^(?:www|cdn|cdn-customers|app|api)\.getro\.com$/.test(host)) continue
    const getro = host.endsWith('.getro.com')
    if (!getro && !JOBISH_HOST.test(host)) continue
    if (!getro && identifyJobSystem(u.href)?.system !== 'careersite') continue
    add(host)
  }
  // A site that is already a jobs host (jobs.example.org) gets no jobs.jobs.example.org guesses.
  if (!/^(?:jobs?|careers?|talent)\./.test(site)) {
    add(`jobs.${site}`)
    add(`careers.${site}`)
  }
  return out.slice(0, MAX_CANDIDATES)
}

/** The site keys to check this run: never checked first, then the longest ago, skipping any checked within the recheck window. */
export function sitesToCheck<T extends { site: string }>(sites: T[], lastChecked: Map<string, Date>, recheckMs: number, now = Date.now()): T[] {
  const seen = new Set<string>()
  const due = sites.filter((s) => {
    if (seen.has(s.site)) return false
    seen.add(s.site)
    const at = lastChecked.get(s.site)
    return !at || now - at.getTime() >= recheckMs
  })
  return due.sort((a, b) => (lastChecked.get(a.site)?.getTime() ?? 0) - (lastChecked.get(b.site)?.getTime() ?? 0))
}
