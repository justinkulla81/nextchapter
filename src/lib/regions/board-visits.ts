// Visitors to a region job board (the main-site board, the embed on a partner's site, the board on an organization's own address),
// counted by a tiny beacon (src/components/regions/BoardVisitBeacon.tsx) into one aggregate row per region, day and source
// ("BoardVisitDay", src/lib/regions/board-visits-server.ts). No personal data: a source is a campaign tag or the referring site's
// bucket, never an address, a person or a cookie. Shown in Reports › Monthly activity as "Board visitors" and in its quarterly CSV.
// Client-safe: no server imports.

/** Crawlers, link previews and scripted clients: never counted (the campaign-link route uses the same list). */
export const BOARD_VISIT_BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|monitor|curl|wget|python|headless|lighthouse|pagespeed/i

/** The day board visitors started counting (this release's batch deploy). Earlier periods say "Collected from" this date. */
export const BOARD_VISITS_FROM = '2026-12-22'

/** The campaign-link route adds this to a board address, so the board knows which of the organization's links brought the visit. */
export const BOARD_LINK_PARAM = 'nc_link'

const BUCKETS = ['search', 'social', 'email', 'nextchapter', 'direct', 'other'] as const
type Bucket = (typeof BUCKETS)[number]

const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|ecosia\.org|baidu\.com|yandex\.[a-z.]+|search\.brave\.com|startpage\.com|kagi\.com)$/
const SOCIAL = /(^|\.)(facebook\.com|fb\.me|fb\.com|instagram\.com|linkedin\.com|lnkd\.in|t\.co|twitter\.com|x\.com|reddit\.com|threads\.net|tiktok\.com|youtube\.com|pinterest\.com|nextdoor\.com|bsky\.app|mastodon\.social)$/
const EMAIL = /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.aol\.com)$/
const OURS = /(^|\.)launchyournextchapter\.com$/

const hostOf = (url: string | null | undefined): string | null => {
  if (!url) return null
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

/** A tag value as we keep it: lower case, letters, digits and dashes, at most 40 characters. Empty when nothing is left. */
export const cleanTag = (raw: string | null | undefined) => (raw ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)

/** The region's partner sites as bare hosts ("liveinlou.com"), from its embed origins: their visits get their own line. */
export const partnerHosts = (embedOrigins: string[]) => [...new Set(embedOrigins.map((o) => hostOf(o)).filter((h): h is string => !!h))]

/**
 * Where a visit came from. The campaign tag first: our own link parameter (one of the organization's campaign links), else a
 * utm_campaign or utm_source. Without a tag, the referring site's bucket: a partner site by name, search, social, email, our own
 * pages, other sites, or direct (no referrer).
 */
export function boardVisitSource(a: { search: string; referrer: string | null | undefined; partners: string[] }): string {
  const q = new URLSearchParams(a.search)
  const link = cleanTag(q.get(BOARD_LINK_PARAM))
  if (link) return `link:${link}`
  const utm = cleanTag(q.get('utm_campaign') || q.get('utm_source'))
  if (utm) return `utm:${utm}`
  const host = hostOf(a.referrer)
  if (!host) return 'direct'
  const partner = a.partners.find((p) => host === p || host.endsWith(`.${p}`))
  if (partner) return `site:${partner}`
  if (OURS.test(host)) return 'nextchapter'
  if (SEARCH.test(host)) return 'search'
  if (EMAIL.test(host)) return 'email'
  if (SOCIAL.test(host)) return 'social'
  return 'other'
}

/** A source as the server accepts it: a bucket, one of the region's partner sites, or a tag. Anything else is refused (null). */
export function acceptBoardVisitSource(raw: unknown, partners: string[]): string | null {
  if (typeof raw !== 'string') return null
  if ((BUCKETS as readonly string[]).includes(raw)) return raw
  const m = /^(site|link|utm):(.+)$/.exec(raw)
  if (!m) return null
  if (m[1] === 'site') return partners.includes(m[2]) ? raw : null
  return cleanTag(m[2]) === m[2] ? raw : null
}

const BUCKET_LABEL: Record<Bucket, string> = {
  search: 'Search engines',
  social: 'Social media',
  email: 'Email (webmail)',
  nextchapter: 'NextChapter pages',
  direct: 'Direct, bookmarks and apps',
  other: 'Other websites',
}

/** A source's line on the report: a campaign link by its name, a tag, a partner site, or the bucket's label. */
export function boardVisitLabel(source: string, links: { key: string; label: string }[]): string {
  if (source in BUCKET_LABEL) return BUCKET_LABEL[source as Bucket]
  const [kind, value] = [source.slice(0, source.indexOf(':')), source.slice(source.indexOf(':') + 1)]
  if (kind === 'link') return `Campaign link: ${links.find((l) => l.key === value)?.label ?? value}`
  if (kind === 'utm') return `Tagged link: ${value}`
  if (kind === 'site') return value
  return source
}
