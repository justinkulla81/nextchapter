// Three benefits for a paying region partner (an economic development organization with a region board, such as One Louisville),
// pure and client-safe. The reads and the daily build are in ./partner-benefits-server.ts.
//
// 1. "<Region> is hiring for these roles": a small labelled box on our public layoff pages for the markets the partner recruits from
//    (Institution.enabledFeatures.trackedMarkets), with two or three roles that fit the laid-off workers and their open-job counts on
//    the partner's region board, linking to that board.
// 2. A monthly jobs report for the partner's region under its name (./partner-report.ts), in its portal and announced in its feed.
// 3. A public "<Region> vs <Market>" comparison page for every market it follows, crediting it with a link to its board.
//
// Who gets them: a real organization (never a demo), on the paid plan, a chamber or economic development organization (./program-org-types.ts).
// The box (1, "Recruiting where the layoffs are") is included with the board, Essentials and Complete alike (owner, 2026-12-21).
// The jobs report (2) and the comparison pages (3) need the Complete package switched on by NextChapter staff
// (enabledFeatures.partnerPackage = 'complete'). A demo organization sees each benefit as a preview in its own portal and never on a
// public page: the daily build reads only real partners.

import { planOf } from '@/lib/plans/entitlements'
import { isRegionalProgramOrg } from './program-org-types'

export type PartnerPackage = 'essentials' | 'complete'

/** enabledFeatures.partnerPackage, set by NextChapter support when a package is sold. Anything else is no package. */
export function readPartnerPackage(enabledFeatures: unknown): PartnerPackage | null {
  const v = (enabledFeatures as { partnerPackage?: unknown } | null)?.partnerPackage
  return v === 'complete' || v === 'essentials' ? v : null
}

export interface PartnerOrgInput {
  plan: string | null | undefined
  isDemo: boolean
  orgType: string | null | undefined
  enabledFeatures: unknown
}

/** The "<Region> is hiring" box is live: a real, paying chamber or economic development organization, on either package (Essentials). */
export function recruitLayoffsOn(o: PartnerOrgInput): boolean {
  return !o.isDemo && isRegionalProgramOrg(o.orgType) && planOf(o.plan) === 'PAID'
}

/** The Complete benefits (the monthly jobs report and the comparison pages) are live: the box's organizations on the Complete package. */
export function partnerBenefitsOn(o: PartnerOrgInput): boolean {
  return recruitLayoffsOn(o) && readPartnerPackage(o.enabledFeatures) === 'complete'
}

/** The portal shows the benefits as a preview (made from the region's real jobs, never published): a demo organization. */
export const partnerBenefitsPreview = (o: PartnerOrgInput) => o.isDemo && isRegionalProgramOrg(o.orgType)

// ── The stored figure ('partner-benefits', rebuilt daily) ──────────────

export interface PartnerRole {
  soc: string
  /** "Registered nurses" */
  title: string
  /** Open jobs in this occupation on the partner's region board when the figure was built. */
  open: number
}

export interface PartnerEntry {
  orgId: string
  orgName: string
  regionSlug: string
  /** "Greater Louisville" */
  regionName: string
  /** The Census metro of the region's anchor city, the A side of its comparison pages. */
  homeCbsa: string | null
  /** Open jobs on the board (internships left out, as on the board's own count). */
  total: number
  /** The board's most-posted roles, white-collar first: the box when the page's industry has no match. */
  top: PartnerRole[]
  /** For each NAICS sector, the roles its laid-off workers fit (staffing pattern and O*NET-similar occupations). */
  bySector: Record<string, PartnerRole[]>
  /** The markets it recruits from (CBSA codes), in its own order. */
  markets: string[]
  /**
   * On the Complete package: its region is credited on comparison pages. False: the layoff-page box only (Essentials). Missing in a
   * figure built before 2026-12-21, when every entry was Complete.
   */
  complete?: boolean
}

/** Whether an entry gets the Complete benefits (comparison page credit and pairs). */
export const entryComplete = (p: Pick<PartnerEntry, 'complete'>) => p.complete !== false

export interface PartnerMarket { name: string; short: string; states: string[] }

export interface PartnerBenefitsFigure {
  builtAt: string
  partners: PartnerEntry[]
  markets: Record<string, PartnerMarket>
  /** The sector with the most laid-off workers in each state, last 90 days (the 'industry-layoffs' figure). */
  stateSector: Record<string, string>
  /** Employers (layoff page slug) with a WARN notice in a partner's market in the last 24 months: the market and the notice's sector. */
  companies: Record<string, { cbsa: string; sector: string | null }>
  /**
   * Every "<Region> vs <Market>" pair ever published for a partner ([a CBSA, b CBSA]). Kept when a partner leaves, so a page once in
   * the sitemap stays there (search indexing rule); only the credit and link go away.
   */
  pairs: [string, string][]
}

export const ROLE_MIN_OPEN = 3
export const BOX_ROLES = 3

/** "registered nurses" → "Registered nurses". */
export const roleTitle = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

const isWhiteCollar = (soc: string) => {
  const m = Number(soc.slice(0, 2))
  return m >= 11 && m <= 29
}

/** The board's most-posted occupations: white-collar first (the jobs report frame), then any, at least ROLE_MIN_OPEN jobs each. */
export function topRoles(counts: Record<string, number>, title: (soc: string) => string, n = BOX_ROLES): PartnerRole[] {
  const all = Object.entries(counts).filter(([, c]) => c >= ROLE_MIN_OPEN).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const pick = [...all.filter(([s]) => isWhiteCollar(s)), ...all.filter(([s]) => !isWhiteCollar(s))].slice(0, n)
  return pick.map(([soc, open]) => ({ soc, title: roleTitle(title(soc)), open }))
}

/**
 * The roles a sector's laid-off workers fit on the board: the occupations the sector employs most (its national staffing pattern),
 * and the O*NET-similar occupations of each, ranked by the board's openings. Empty when fewer than two have openings.
 */
export function sectorRoles(
  pattern: { soc: string }[],
  similar: Record<string, { soc: string }[]>,
  counts: Record<string, number>,
  title: (soc: string) => string,
  n = BOX_ROLES,
): PartnerRole[] {
  const seen = new Set<string>()
  const cands: PartnerRole[] = []
  for (const o of pattern) {
    for (const soc of [o.soc, ...(similar[o.soc] ?? []).map((x) => x.soc)]) {
      if (seen.has(soc)) continue
      seen.add(soc)
      const open = counts[soc] ?? 0
      if (open >= ROLE_MIN_OPEN) cands.push({ soc, title: roleTitle(title(soc)), open })
    }
  }
  const out = cands.sort((a, b) => b.open - a.open || a.soc.localeCompare(b.soc)).slice(0, n)
  return out.length >= 2 ? out : []
}

// ── Which partner a public page shows ────────────────────────────────

/** FNV-1a: a stable number from the page address, so the same page always shows the same partner and pages share them fairly. */
export function pageHash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export const pickFair = <T,>(list: T[], key: string): T | null => (list.length ? list[pageHash(key) % list.length] : null)

export interface PartnerBox {
  orgId: string
  orgName: string
  regionSlug: string
  regionName: string
  /** The market the page is about (CBSA) and its short name ("Dallas"). */
  market: string
  marketName: string
  roles: PartnerRole[]
  /** True when the roles fit the page's laid-off industry; false when they are the board's most-posted roles. */
  matched: boolean
  sectorLabel: string | null
  total: number
  /** The board, with pay shown in the market's prices (the board's own "Compare pay to where you live"). */
  href: string
  builtAt: string
}

export type PartnerPage = { kind: 'state'; state: string; path: string } | { kind: 'company'; slug: string; path: string }

function boxFor(fig: PartnerBenefitsFigure, p: PartnerEntry, market: string, sector: string | null, sectorName: (c: string) => string | null): PartnerBox | null {
  const m = fig.markets[market]
  const fit = sector ? p.bySector[sector] ?? [] : []
  const roles = fit.length ? fit : p.top
  if (!m || roles.length < 2) return null
  return {
    orgId: p.orgId, orgName: p.orgName, regionSlug: p.regionSlug, regionName: p.regionName, market, marketName: m.short,
    roles, matched: fit.length > 0, sectorLabel: fit.length && sector ? sectorName(sector) : null, total: p.total,
    href: `/jobs/region/${p.regionSlug}?from=${market}`, builtAt: fig.builtAt,
  }
}

/**
 * The partner box for a public layoff page, or null. A state page: partners with a market in that state. An employer page: partners
 * recruiting from the market of the employer's notice. Several partners: one, picked by the page address (pickFair).
 */
export function partnerBoxFor(fig: PartnerBenefitsFigure | null, page: PartnerPage, sectorName: (c: string) => string | null): PartnerBox | null {
  if (!fig?.partners?.length) return null
  if (page.kind === 'state') {
    const st = page.state.toUpperCase()
    const cands = fig.partners.flatMap((p) => {
      const market = p.markets.find((c) => fig.markets[c]?.states.includes(st))
      return market ? [{ p, market }] : []
    })
    const hit = pickFair(cands, page.path)
    return hit ? boxFor(fig, hit.p, hit.market, fig.stateSector[st] ?? null, sectorName) : null
  }
  const c = fig.companies[page.slug]
  if (!c) return null
  const hit = pickFair(fig.partners.filter((p) => p.markets.includes(c.cbsa)), page.path)
  return hit ? boxFor(fig, hit, c.cbsa, c.sector, sectorName) : null
}

/** The partner a "<A> vs <B>" page credits: an active partner whose region is A and who recruits from B (one, fairly), or null. */
export function partnerForPair(fig: PartnerBenefitsFigure | null, a: string, b: string, path: string): PartnerEntry | null {
  if (!fig?.partners?.length) return null
  return pickFair(fig.partners.filter((p) => entryComplete(p) && p.homeCbsa === a && p.markets.includes(b)), path)
}

/** The pairs to publish now: the ones kept from before, plus each active Complete partner's region against each of its markets. */
export function partnerPairs(kept: [string, string][], partners: Pick<PartnerEntry, 'homeCbsa' | 'markets' | 'complete'>[]): [string, string][] {
  const out: [string, string][] = []
  const seen = new Set<string>()
  const add = (a: string, b: string) => {
    const k = `${a}|${b}`
    if (a === b || seen.has(k) || !/^\d{5}$/.test(a) || !/^\d{5}$/.test(b)) return
    seen.add(k)
    out.push([a, b])
  }
  for (const [a, b] of kept) add(a, b)
  for (const p of partners) if (p.homeCbsa && entryComplete(p)) for (const m of p.markets) add(p.homeCbsa, m)
  return out
}

// ── Clicks (Reports › Recruiting where the layoffs are) ──────────────────────────────

export const PARTNER_CLICK_EVENTS = ['partner_hiring_box_clicked', 'comparison_partner_link_clicked'] as const
export type PartnerClickEvent = (typeof PARTNER_CLICK_EVENTS)[number]
export const isPartnerClickEvent = (v: unknown): v is PartnerClickEvent => typeof v === 'string' && (PARTNER_CLICK_EVENTS as readonly string[]).includes(v)

export interface ClickRow { month: string; market: string; event: string; n: number }

/** Clicks as a table: one row per market, one column per month (newest first), the two kinds summed and shown apart. */
export function clickTable(rows: ClickRow[], marketName: (cbsa: string) => string): { market: string; name: string; byMonth: Record<string, { box: number; compare: number }> }[] {
  const by = new Map<string, Record<string, { box: number; compare: number }>>()
  for (const r of rows) {
    const m = by.get(r.market) ?? {}
    const cell = (m[r.month] ??= { box: 0, compare: 0 })
    if (r.event === 'partner_hiring_box_clicked') cell.box += r.n
    else cell.compare += r.n
    by.set(r.market, m)
  }
  return [...by.entries()]
    .map(([market, byMonth]) => ({ market, name: marketName(market), byMonth }))
    .sort((a, b) => total(b.byMonth) - total(a.byMonth) || a.name.localeCompare(b.name))
}

const total = (m: Record<string, { box: number; compare: number }>) => Object.values(m).reduce((s, c) => s + c.box + c.compare, 0)

/** The last `n` months as "YYYY-MM", newest first. */
export function lastMonths(now: Date, n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7))
}
