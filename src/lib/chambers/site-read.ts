/**
 * What a chamber's own website says about it, read from a few public pages (sites.ts fetches them; this file has no network or
 * database, so the rules are tested on saved pages). Templates and keyword lists only, no AI:
 *
 *  - members: "over 1,200 members", "1,800 member businesses"
 *  - chamber software (GrowthZone/ChamberMaster, MemberClicks, Weblink, Novi AMS, Wild Apricot, iMIS, ...) from link, script and
 *    iframe hosts: an integration point for us, not a competitor
 *  - job boards and talent tools it already pays for (Getro, JBoard, YM Careers, JobTarget, MakeMyMove, ...)
 *  - work with the local workforce board, American Job Center or rapid response
 *  - business attraction (it runs economic development) and talent attraction
 *  - themes: innovation, unemployment or job loss, AI and the future of work
 *  - RFPs it puts out, and grants it says it won
 *
 * Every finding keeps the short phrase and the page it came from, so the score's note can say why.
 */

export interface Hit { phrase: string; page: string }
export interface VendorHit { vendor: string; page: string }
export interface SiteRfp { title: string; url: string; page: string; related: boolean }
export interface SiteAward { phrase: string; amount: number | null; page: string; related: boolean }

export interface SiteSignals {
  pages: string[]
  members: { count: number; phrase: string; page: string } | null
  software: VendorHit[]
  jobBoards: VendorHit[]
  talentVendors: VendorHit[]
  /** level 'board': names the area's workforce board, a job center or rapid response; 'generic': talks about workforce programs. */
  workforce: (Hit & { level: 'board' | 'generic' }) | null
  businessAttraction: Hit | null
  /** The site shows the chamber running economic development itself (site selection, incentives, "chamber and economic development"). */
  runsEdo: Hit | null
  talentAttraction: Hit | null
  themes: { innovation: Hit | null; unemployment: Hit | null; ai: Hit | null }
  rfps: SiteRfp[]
  awards: SiteAward[]
}

export type SiteStatus = 'ok' | 'blocked' | 'robots' | 'error' | 'no-site'

export const SITE_USER_AGENT = 'NextChapter/1.0 (+https://launchyournextchapter.com)'
const ROBOTS_AGENT = 'nextchapter'

// ── robots.txt ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Whether robots.txt lets our agent read a path: the group naming NextChapter if there is one, else the "*" group. */
export function robotsAllowsPath(txt: string, path: string): boolean {
  type Group = { agents: string[]; rules: { allow: boolean; path: string }[] }
  const groups: Group[] = []
  let cur: Group | null = null
  let lastAgent = false
  for (const raw of txt.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(raw.replace(/#.*/, ''))
    if (!m) continue
    const key = m[1].toLowerCase()
    if (key === 'user-agent') {
      if (!lastAgent || !cur) { cur = { agents: [], rules: [] }; groups.push(cur) }
      cur.agents.push(m[2].toLowerCase())
      lastAgent = true
      continue
    }
    lastAgent = false
    if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ allow: key === 'allow', path: m[2] })
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== '*' && ROBOTS_AGENT.includes(a.replace(/\/.*$/, '')))) ?? groups.find((g) => g.agents.includes('*'))
  if (!mine) return true
  let best: { allow: boolean; len: number } | null = null
  for (const r of mine.rules) {
    if (!r.path) continue // "Disallow:" with nothing allows everything
    const re = new RegExp('^' + r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length }
  }
  return best ? best.allow : true
}

/** A page that is a block, not the site: a challenge page, a captcha, an access-denied wall, or a login. */
export function looksBlocked(status: number, html: string): boolean {
  if ([401, 403, 406, 429].includes(status)) return true
  if (html.length < 40_000 && /cf-chl-|challenge-platform|captcha|Attention Required!|Just a moment\.\.\.|Access denied|verify you are (a )?human|Request unsuccessful\. Incapsula/i.test(html)) return true
  return false
}

// ── html helpers ────────────────────────────────────────────────────────────────────────────────────────────────────

const ENTITY: Record<string, string> = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…' }
const decode = (s: string) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e.toLowerCase()] ?? m)

/** The visible text of a page, one space between words. */
export function pageText(html: string): string {
  return decode(html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h\d|section|article|tr|br|header|footer|nav|ul|ol|td)>|<br\s*\/?>/gi, '. ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/(\. ){2,}/g, '. ')
    .trim()
}

export interface PageLink { url: string; text: string }

/** Every link on a page, made absolute. */
export function pageLinks(html: string, base: string): PageLink[] {
  const out: PageLink[] = []
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: string
    try { url = new URL(decode(m[1]).trim(), base).toString() } catch { continue }
    if (!/^https?:/i.test(url)) continue
    out.push({ url, text: pageText(m[2]).slice(0, 160) })
  }
  return out
}

/** Every host a page loads or links to (links, scripts, iframes, forms, images), lower case. */
export function pageHosts(html: string, base: string): string[] {
  const hosts = new Set<string>()
  for (const m of html.matchAll(/\b(?:href|src|action|data-src)\s*=\s*["']([^"']+)["']/gi)) {
    try { hosts.add(new URL(decode(m[1]).trim(), base).hostname.toLowerCase()) } catch { /* not a URL */ }
  }
  for (const m of html.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) hosts.add(m[1].toLowerCase())
  return [...hosts]
}

/** The site's own domain: the host without www. Two hosts are one site when one ends with the other's base. */
export const baseDomain = (host: string) => host.toLowerCase().replace(/^(www\d?|home|web|m)\./, '')
export const sameSite = (a: string, b: string) => {
  const x = baseDomain(a), y = baseDomain(b)
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`)
}

// ── which pages to read ─────────────────────────────────────────────────────────────────────────────────────────────

const ABOUT_LINK = /\b(membership|become a member|join( us| the chamber| now)?|member benefits|about( us)?|who we are)\b/i
const FOCUS_LINK = /\b(workforce|talent|initiatives?|programs?|advocacy|public policy|policy agenda|legislative agenda|economic development|priorities|news|press)\b/i
const RFP_LINK = /\b(rfps?|rfqs?|requests? for (proposals?|qualifications)|bids?( (and|&) proposals?)?|procurement|solicitations?)\b/i

/** Up to three more pages from the home page: membership or about, a focus page (workforce, initiatives, policy, news), and an RFP page if it has one. Own site only. */
export function choosePages(home: string, links: PageLink[]): { about: string | null; focus: string | null; rfp: string | null } {
  const host = (() => { try { return new URL(home).hostname } catch { return '' } })()
  const own = links.filter((l) => { try { const u = new URL(l.url); return sameSite(u.hostname, host) && !/\.(pdf|jpe?g|png|docx?|xlsx?|zip)$/i.test(u.pathname) && u.pathname.length > 1
    // Never the member directory (One Louisville's blocks readers; a directory is many pages, not one).
    && !/director(y|ies)|\/list\b|\/members?\//i.test(`${u.pathname} ${l.text}`) } catch { return false } })
  const hay = (l: PageLink) => `${l.text} ${decodeURIComponent(new URL(l.url).pathname).replace(/[-_/]/g, ' ')}`
  const first = (re: RegExp, not: string[] = []) => own.find((l) => re.test(hay(l)) && !not.includes(l.url))?.url ?? null
  const about = own.find((l) => /\bmembership\b|become a member|member benefits/i.test(hay(l)))?.url ?? first(ABOUT_LINK)
  const rfp = first(RFP_LINK, [about ?? ''])
  // Workforce and talent first, then initiatives and policy, then news.
  const focus = own.find((l) => /\b(workforce|talent)\b/i.test(hay(l)) && l.url !== about && l.url !== rfp)?.url
    ?? own.find((l) => /\b(initiatives?|advocacy|public policy|policy agenda|legislative agenda|priorities|economic development)\b/i.test(hay(l)) && l.url !== about && l.url !== rfp)?.url
    ?? own.find((l) => FOCUS_LINK.test(hay(l)) && l.url !== about && l.url !== rfp)?.url ?? null
  return { about, focus, rfp }
}

// ── readers ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const SOFTWARE: [string, RegExp][] = [
  ['GrowthZone / ChamberMaster', /growthzoneapp\.com|growthzonecms|growthzone\.com|chambermaster\.com|micronetonline\.com/],
  ['MemberClicks', /memberclicks\.(net|com)/],
  ['Weblink', /weblinkconnect\.com|weblinkinternational\.com|weblink\.cloud/],
  ['Novi AMS', /noviams\.com/],
  ['Wild Apricot', /wildapricot\.(org|com)/],
  ['iMIS', /(^|\.)imis\.com|imiscloud\.com/],
  ['ChamberNation', /chambernation\.com/],
  ['Glue Up', /glueup\.com/],
  ['YourMembership', /yourmembership\.com/],
  ['Neon CRM', /neoncrm\.com/],
  ['Member365', /member365\.com/],
]
const JOB_BOARDS: [string, RegExp][] = [
  ['Getro', /(^|\.)getro\.(com|org)/],
  ['JBoard', /jboard\.io/],
  ['Cavuno', /cavuno\.(com|io)/],
  ['YM Careers', /ymcareers\.com|careerwebsite\.com/],
  ['JobTarget', /jobtarget\.com/],
  ['Recruitology', /recruitology\.com/],
  ['Smart Job Board', /smartjobboard\.com/],
  ['Jobboard.io', /jobboard\.io/],
  ['Circa', /circaworks\.com/],
]
const TALENT_VENDORS: [string, RegExp][] = [
  ['MakeMyMove', /makemymove\.com/],
  ['Live + Work (Ascend)', /ascendwv\.com/],
]

/** A GrowthZone directory page ("business.<chamber>.org/list", "/list/member/...") counts as GrowthZone even on the chamber's own host. */
const GROWTHZONE_PATH = /\/list\/(member|ql|searchalpha|category)\b|\/directory\/(FindStartsWith|Search)/i

/** The sentence around a match, cut at whole words (never "ture . Utilities"). */
function snippet(text: string, index: number, len: number): string {
  let s = Math.max(0, index - 50), e = Math.min(text.length, index + len + 60)
  // Start at the sentence (". ") or, failing that, a word boundary; end the same way.
  const dot = text.lastIndexOf('. ', index)
  if (dot >= s) s = dot + 2
  else while (s > 0 && /\S/.test(text[s - 1])) s++
  const end = text.indexOf('. ', index + len)
  if (end >= 0 && end <= e) e = end + 1
  else while (e < text.length && /\S/.test(text[e])) e--
  return `${s > 0 && text[s - 2] !== '.' ? '…' : ''}${text.slice(s, Math.max(e, index + len)).trim()}${e < text.length && text[e - 1] !== '.' ? '…' : ''}`.replace(/\s+/g, ' ')
}

/** The first match on any page: in the page's own content first (menus, headers and footers left out), then anywhere. */
function find(pages: { url: string; text: string; body: string }[], re: RegExp): Hit | null {
  for (const field of ['body', 'text'] as const) {
    for (const p of pages) {
      const m = re.exec(p[field])
      re.lastIndex = 0
      if (m) return { phrase: snippet(p[field], m.index, m[0].length), page: p.url }
    }
  }
  return null
}

/** A page's content without its menus, header and footer, where a quote reads as a sentence. */
export function bodyText(html: string): string {
  return pageText(html.replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(ul|div)\b[^>]*class=["'][^"']*\b(menu|nav|navbar|dropdown|footer)\b[^"']*["'][\s\S]*?<\/\1>/gi, ' '))
}

const MEMBER_RE = /(?:over|more than|nearly|almost|approximately|about|around|some|of|than)?\s*\b(\d{1,3}(?:,\d{3})+|\d{2,5})\s*\+?\s*(member(?:s|ship)?\b|member (?:businesses|companies|organizations|firms)|investors?\b|investor companies)/gi
// "7,200 Regional Chamber Members", "1,100 business members": a count with a word or two between it and "members" (Des Moines, 2026-12-22).
const MEMBER_GAP = /\b(\d{1,3}(?:,\d{3})+|\d{2,5})\s*\+?\s*((?:regional|chamber|business|local|active|partner|affiliate|corporate|small business)\s+){1,2}members\b/gi
const MEMBER_ALT = /\b(?:represent(?:s|ing)?|network of|serv(?:es|ing)|membership of|community of)\s+(?:over |more than |nearly |about |approximately )?(\d{1,3}(?:,\d{3})+|\d{2,5})\s*\+?\s*(businesses|companies|organizations|employers)\b/gi

/** The member count a page states, the largest plausible one ("over 1,200 members"); years ("2026 Member Directory") are not counts. */
export function readMembers(pages: { url: string; text: string }[]): SiteSignals['members'] {
  let best: SiteSignals['members'] = null
  for (const p of pages) {
    for (const re of [MEMBER_RE, MEMBER_GAP, MEMBER_ALT]) {
      for (const m of p.text.matchAll(re)) {
        const raw = m[1]
        const n = Number(raw.replace(/,/g, ''))
        if (!raw.includes(',') && n >= 1900 && n <= 2040) continue
        if (n < 15 || n > 40_000) continue
        // "member benefits", "membership levels" after a price ("$350 membership") are not counts.
        const before = p.text.slice(Math.max(0, (m.index ?? 0) - 3), (m.index ?? 0) + m[0].indexOf(raw))
        if (/\$\s*$/.test(before) || /\$/.test(m[0])) continue
        if (/^membership$/i.test(m[2]) && !/\b(of|than|over|nearly|about|approximately)\b/i.test(m[0])) continue
        // "100 members of the Board", "12 members of our staff": people on a board or staff, not member organizations.
        const after = p.text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 30)
        if (/^\s*(of|on|from)\s+(the|our|its)?\s*(board|staff|team|committee|council|executive)/i.test(after)) continue
        if (!best || n > best.count) best = { count: n, phrase: snippet(p.text, m.index ?? 0, m[0].length), page: p.url }
      }
    }
  }
  return best
}

const WORKFORCE_STRONG = /\bamerican job cent(er|re)s?\b|\bcareer ?(source|link)\b|\bwork ?source\b|\brapid response\b|\bworkforce (development |investment )?board\b|\bWIOA\b|\bone-stop (career )?cent(er|re)s?\b|\bdislocated workers?\b/i
const WORKFORCE_GENERIC = /\bworkforce (development|solutions|initiatives?|programs?|readiness|partners?)\b|\btalent pipeline\b|\bcareer pathways?\b|\bapprenticeships?\b|\bupskilling\b/i
const BUSINESS_ATTRACT = /\b(business (attraction|recruitment|retention and expansion)|site selection|available (sites|buildings|properties)|property (search|locator|finder)|relocate your business|expand(ing)? your business here|business incentives|tax incentives|economic development (organization|partnership|services|team|division))\b/i
const RUNS_EDO = /\bchamber(?: of commerce)? (?:and|&) economic development\b|\beconomic development (?:and|&) chamber\b|\b(site selection|property (search|locator|finder)|available (sites|buildings)|business incentives)\b/i
const TALENT_ATTRACT = /\b(talent attraction|attract(ing)? (top )?talent|why live (in|here)|living here|live, work(,| and) play|relocat(e|ing|ion) (to|here|guide|package|incentives?)|remote workers?( program| incentive)?|come home|homecoming|boomerang|newcomers? (guide|program))\b/i
const MOVE_TO = /\b(move|moving|relocate) to [A-Z][a-z]+|\b[Ll]iving in (?!The\b)[A-Z][a-z]+/
const THEME_INNOVATION = /\b(innovative|innovation (district|hub|economy|ecosystem|agenda)|forward[- ]looking|future[- ]ready|tech(nology)? hub|startup ecosystem|innovation)\b/i
const THEME_UNEMPLOYMENT = /\b(unemploy(ment|ed)|job loss(es)?|laid[- ]off|layoffs?|displaced workers?|dislocated workers?|out of work|job seekers?)\b/i
const THEME_AI = /\b(artificial intelligence|future of work|reskill(ing)?|upskill(ing)?|automation|AI[- ](ready|readiness|adoption|skills|workforce|literacy|tools)|generative AI)\b/i
const THEME_AI_CASED = /\bAI\b[^.]{0,50}\b(work(ers|force|place)?|jobs?|skills?|talent|employ\w*|careers?)\b|\b(work(ers|force|place)?|jobs?|skills?|talent|careers?) [^.]{0,40}\bAI\b/

const RFP_TITLE = /\b(RFPs?|RFQs?|requests? for (proposals?|qualifications|information)|invitation to bid|bid (notice|opportunit)|solicitation)\b/i
const RFP_RELATED = /\b(job board|talent|workforce|career|recruit(ing|ment)?|attraction|marketing|campaign|branding|website|web site|membership (software|management|database)|CRM|study|survey|assessment|strategy|AI|artificial intelligence|reskill|upskill|training|relocation)\b/i
const AWARD_RE = /\b(awarded|received|receives|secured|wins?|won|announced)\b[^.]{0,90}?\$\s?([\d.,]+)\s*(million|m\b|thousand|k\b)?[^.]{0,90}?\b(grants?|award|funding)\b/gi
const AWARD_RELATED = /\b(workforce|talent|training|WIOA|EDA|Economic Development Administration|Department of Labor|DOL|apprentice|reskill|upskill|AI|artificial intelligence|tech hub|career|jobs?)\b/i

function amountOf(num: string, unit: string | undefined): number | null {
  const n = Number(num.replace(/,/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  const u = (unit ?? '').toLowerCase()
  return u.startsWith('m') ? n * 1e6 : u.startsWith('t') || u === 'k' ? n * 1e3 : n
}

export interface ReadInput {
  /** The pages read: url, raw html. The first is the home page. */
  pages: { url: string; html: string }[]
  /** The workforce boards that serve the chamber's county: names, public names and website domains. */
  boards?: { name: string; knownAs?: string | null; domain?: string | null }[]
}

export function readSite(input: ReadInput): SiteSignals {
  const pages = input.pages.map((p) => ({ url: p.url, html: p.html, text: pageText(p.html), body: bodyText(p.html) }))
  const vendors = (list: [string, RegExp][], extra?: (p: (typeof pages)[number]) => string | null): VendorHit[] => {
    const out: VendorHit[] = []
    for (const p of pages) {
      const hosts = pageHosts(p.html, p.url)
      for (const [vendor, re] of list) if (!out.some((o) => o.vendor === vendor) && hosts.some((h) => re.test(h))) out.push({ vendor, page: p.url })
      const x = extra?.(p)
      if (x && !out.some((o) => o.vendor === x)) out.push({ vendor: x, page: p.url })
    }
    return out
  }
  const software = vendors(SOFTWARE, (p) => (GROWTHZONE_PATH.test(p.html) ? 'GrowthZone / ChamberMaster' : null))
  const jobBoards = vendors(JOB_BOARDS)
  const talentVendors = vendors(TALENT_VENDORS)

  // Workforce: the area's own board by name or website first, then job centers / rapid response, then workforce talk.
  let workforce: SiteSignals['workforce'] = null
  for (const b of input.boards ?? []) {
    const names = [b.knownAs, b.name.replace(/\b(Inc|Incorporated)\b\.?/g, '').trim()].filter((n): n is string => !!n && n.length > 6)
    for (const n of names) {
      const h = find(pages, new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'))
      if (h) { workforce = { ...h, level: 'board' }; break }
    }
    if (!workforce && b.domain) {
      const d = b.domain
      const p = pages.find((pg) => pageHosts(pg.html, pg.url).some((h) => sameSite(h, d)))
      if (p) workforce = { phrase: `links to ${d}`, page: p.url, level: 'board' }
    }
    if (workforce) break
  }
  if (!workforce) { const h = find(pages, WORKFORCE_STRONG); if (h) workforce = { ...h, level: 'board' } }
  if (!workforce) { const h = find(pages, WORKFORCE_GENERIC); if (h) workforce = { ...h, level: 'generic' } }

  const ai = find(pages, THEME_AI) ?? find(pages, THEME_AI_CASED)

  // RFPs: a link that names one ("RFP: Talent attraction campaign"), or a generic "Download RFP" link under a heading.
  const rfps: SiteRfp[] = []
  for (const p of pages) {
    for (const m of p.html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let url: string
      try { url = new URL(decode(m[1]).trim(), p.url).toString() } catch { continue }
      const text = pageText(m[2]).slice(0, 160)
      const generic = /^(download|view|read|see|open)( the)?( full)? (rfps?|rfqs?|request for proposals?|bid|solicitation)( document| here)?$|^(rfp|rfq)( document)?$/i.test(text.trim())
      let title = text
      if (generic || (!RFP_TITLE.test(text) && /\brfps?\b|request-for-proposal|\brfq\b/i.test(url) && /\.pdf$|\.docx?$/i.test(url))) {
        const before = p.html.slice(Math.max(0, (m.index ?? 0) - 4000), m.index ?? 0)
        const heads = [...before.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)].map((h) => pageText(h[1])).filter((t) => t.length > 3)
        if (!heads.length) continue
        title = `${heads[heads.length - 1]} (RFP)`
      } else if (text.length < 8 || !RFP_TITLE.test(text)) continue
      // A menu item ("RFPs", "Careers & RFP's", "Bids and proposals"), not one RFP.
      if (title.length > 160 || /^(rfps?|bids?|requests? for proposals?|procurement|solicitations?)$/i.test(title.trim())
        || (title.split(/\s+/).length <= 4 && /\b(rfp'?s|rfqs|bids|proposals|solicitations)\b/i.test(title) && !/\(RFP\)$/.test(title))) continue
      if (rfps.some((r) => r.url === url)) continue
      rfps.push({ title, url, page: p.url, related: RFP_RELATED.test(title) })
    }
  }

  const awards: SiteAward[] = []
  for (const p of pages) {
    for (const m of p.text.matchAll(AWARD_RE)) {
      const phrase = snippet(p.text, m.index ?? 0, m[0].length)
      if (awards.some((a) => a.phrase === phrase)) continue
      const around = p.text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 120).split(/\. /)[0]
      awards.push({ phrase: snippet(p.text, m.index ?? 0, around.length), amount: amountOf(m[2], m[3]), page: p.url, related: AWARD_RELATED.test(around) })
      if (awards.length >= 5) break
    }
  }

  return {
    pages: pages.map((p) => p.url),
    members: readMembers(pages),
    software, jobBoards, talentVendors, workforce,
    businessAttraction: find(pages, BUSINESS_ATTRACT),
    runsEdo: find(pages, RUNS_EDO),
    talentAttraction: find(pages, TALENT_ATTRACT) ?? find(pages, MOVE_TO) ?? (talentVendors[0] ? { phrase: `uses ${talentVendors[0].vendor}`, page: talentVendors[0].page } : null),
    themes: { innovation: find(pages, THEME_INNOVATION), unemployment: find(pages, THEME_UNEMPLOYMENT), ai },
    rfps: rfps.slice(0, 8),
    awards,
  }
}

/** The page's path for a note ("onelouisville.org/membership"). */
export const shortPage = (url: string) => { try { const u = new URL(url); return `${baseDomain(u.hostname)}${u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')}` } catch { return url } }
