import { baseDomain, choosePages, looksBlocked, pageLinks, pageText, readSite, robotsAllowsPath, SITE_USER_AGENT, type SiteSignals, type SiteStatus } from './site-read'

/**
 * Reads one chamber's website (sites.ts runs it for every chamber, monthly): the home page, then at most three more of its own
 * pages that choosePages picks. robots.txt is checked for every host before a page is read; a block (403, captcha, challenge,
 * login) is recorded as blocked and never worked around; one honest user agent; 12 s and 1.5 MB at most per page.
 * No database here, so it can be tried from a script.
 */

const PAGE_TIMEOUT = 12_000
const MAX_BYTES = 1_500_000

export async function getText(url: string, ms = PAGE_TIMEOUT): Promise<{ status: number; url: string; html: string } | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': SITE_USER_AGENT, Accept: 'text/html,application/xhtml+xml' }, redirect: 'follow', signal: AbortSignal.timeout(ms) })
    const type = res.headers.get('content-type') ?? ''
    if (res.ok && type && !/html|text\/plain|xml/i.test(type)) return { status: res.status, url: res.url || url, html: '' }
    const reader = res.body?.getReader()
    if (!reader) return { status: res.status, url: res.url || url, html: '' }
    const dec = new TextDecoder()
    let html = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      html += dec.decode(value, { stream: true })
      if (html.length > MAX_BYTES) { await reader.cancel().catch(() => null); break }
    }
    return { status: res.status, url: res.url || url, html }
  } catch {
    return null
  }
}

export type Board = { name: string; knownAs: string | null; domain: string | null }

export async function readChamberSite(website: string, boards: Board[], robotsCache = new Map<string, string | null>()): Promise<{ status: SiteStatus; domain: string | null; signals: SiteSignals | null; rfpText: string | null }> {
  const start = /^https?:/i.test(website) ? website : `https://${website}`
  const robots = async (u: URL) => {
    if (!robotsCache.has(u.origin)) {
      const r = await getText(`${u.origin}/robots.txt`, 8_000)
      robotsCache.set(u.origin, r && r.status === 200 && !/<html/i.test(r.html.slice(0, 500)) ? r.html : null)
    }
    const txt = robotsCache.get(u.origin)
    return txt == null || robotsAllowsPath(txt, u.pathname || '/')
  }
  let first: URL
  try { first = new URL(start) } catch { return { status: 'no-site', domain: null, signals: null, rfpText: null } }
  if (!(await robots(first))) return { status: 'robots', domain: baseDomain(first.hostname), signals: null, rfpText: null }
  let home = await getText(first.toString())
  if (!home && first.protocol === 'https:') home = await getText(first.toString().replace(/^https:/, 'http:'))
  if (!home || home.status >= 500 || (home.status >= 400 && !looksBlocked(home.status, home.html))) return { status: 'error', domain: null, signals: null, rfpText: null }
  const landed = new URL(home.url)
  const domain = baseDomain(landed.hostname)
  if (looksBlocked(home.status, home.html)) return { status: 'blocked', domain, signals: null, rfpText: null }
  if (landed.origin !== first.origin && !(await robots(landed))) return { status: 'robots', domain, signals: null, rfpText: null }
  const pick = choosePages(home.url, pageLinks(home.html, home.url))
  const pages = [{ url: home.url, html: home.html }]
  let rfpText: string | null = null
  for (const [kind, url] of Object.entries(pick)) {
    if (!url || pages.some((p) => p.url === url)) continue
    const u = new URL(url)
    if (!(await robots(u))) continue
    const r = await getText(url)
    if (!r || r.status >= 400 || looksBlocked(r.status, r.html) || !r.html) continue
    pages.push({ url: r.url, html: r.html })
    if (kind === 'rfp') rfpText = pageText(r.html)
  }
  return { status: 'ok', domain, signals: readSite({ pages, boards }), rfpText }
}

