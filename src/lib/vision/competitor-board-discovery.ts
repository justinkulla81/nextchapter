import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { parseRobots, robotsAllows } from '@/lib/jobs/employer-site-core'
import { boardRoot, type BoardPlatform } from './competitor-boards-core'
import { candidateBoardUrls, detectBoardPlatform, siteHost, sitesToCheck } from './competitor-board-discovery-core'

// The monthly search for new competitor job boards. Getro (Findem), Cavuno and JBoard publish no customer lists, so we look
// where their customers are: the websites of the economic development groups, workforce boards, chambers and community jobs
// programs in our directories (LocalPartnerOrg, WorkforceBoard, and CRM organizations named like one). For each site: its home
// page (is it itself a board?), then the links on it to a jobs/careers/talent host or a getro.com board, then jobs.<site> and
// careers.<site>. A page that loads a platform's assets is a board on it. A new one is added to the tracked boards with the
// organization and its state, marked as found by the search; the Wednesday run reads it and files the organization in the CRM.
//
// Runs weekly in bundle-sunday with a 9-minute budget; each site is rechecked after 30 days, so every site is searched about
// once a month. robots.txt is respected and the identified user agent is sent. Database per run: one narrow read of the
// directories' websites (~4k rows, ~150 B each) and of the probe ledger (~4k rows, ~60 B), one upsert per site checked.

const RECHECK_MS = 30 * 24 * 3600_000
const WORKERS = 16
const FETCH_TIMEOUT_MS = 12_000
const MAX_PAGE_BYTES = 1_500_000
const CHAMBER_LIKE = '(chamber|economic development|development (authority|council|corporation|alliance|partnership|board)|\\medc\\M|growth (alliance|partnership)|workforce)'
/** The competitor card each platform belongs to (the same mapping as the admin page's add form). */
const PLATFORM_COMPETITOR: Record<BoardPlatform, string[]> = { GETRO: ['findem', 'getro'], CAVUNO: ['cavuno'], JBOARD: ['jboard'] }

interface Site { site: string; url: string; sourceKind: string; sourceId: string; name: string; state: string | null }

async function fetchPage(url: string, anyType = false): Promise<{ url: string; html: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'User-Agent': USER_AGENT, Accept: anyType ? '*/*' : 'text/html' }, redirect: 'follow' })
    if (!res.ok || (!anyType && !/text\/html/i.test(res.headers.get('content-type') ?? 'text/html'))) return null
    const html = await res.text()
    return { url: res.url || url, html: html.slice(0, MAX_PAGE_BYTES) }
  } catch {
    return null
  }
}

const robotsCache = new Map<string, ReturnType<typeof parseRobots>>()
async function allowed(url: string): Promise<boolean> {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (!robotsCache.has(u.host)) {
    const r = await fetchPage(`${u.protocol}//${u.host}/robots.txt`, true)
    robotsCache.set(u.host, parseRobots(r?.html ?? ''))
  }
  return robotsAllows(robotsCache.get(u.host)!, u.pathname || '/')
}

/** The site's board, if it has one on a competitor's software: the page and the platform. */
export async function checkSite(s: Site): Promise<{ platform: BoardPlatform; boardUrl: string } | null> {
  if (!(await allowed(s.url))) return null
  const home = await fetchPage(s.url)
  if (!home) return null
  const own = detectBoardPlatform(home.html)
  // The site itself is the board only when the platform runs the page (not a logo or widget on the organization's own site).
  if (own && boardLike(home.html, own)) return { platform: own, boardUrl: home.url }
  for (const c of candidateBoardUrls(home.html, home.url)) {
    if (!(await allowed(c))) continue
    const page = await fetchPage(c)
    const platform = page && detectBoardPlatform(page.html)
    if (page && platform) return { platform, boardUrl: page.url }
  }
  return null
}

/** A page the platform itself serves, not an organization page that embeds a link or image from it. */
function boardLike(html: string, platform: BoardPlatform): boolean {
  if (platform === 'GETRO') return /cdn\.getro\.com\/assets\/_next\//i.test(html)
  if (platform === 'CAVUNO') return /cavuno\.com\/\?ref=/i.test(html)
  return /window\.\$jBoard\b/.test(html)
}

async function loadSites(): Promise<Site[]> {
  const [partners, boards, crm] = await Promise.all([
    prisma.localPartnerOrg.findMany({ where: { website: { not: null }, kind: { not: 'STATE_AGENCY' } }, select: { id: true, name: true, state: true, website: true } }),
    prisma.workforceBoard.findMany({ where: { website: { not: null } }, select: { id: true, name: true, state: true, website: true } }),
    prisma.$queryRawUnsafe<{ id: string; name: string; state: string | null; website: string }[]>(
      `SELECT id, name, "usState" AS state, website FROM "CrmOrganization" WHERE website IS NOT NULL AND name ~* $1 LIMIT 5000`, CHAMBER_LIKE,
    ),
  ])
  const rows: Site[] = []
  const push = (kind: string, r: { id: string; name: string; state: string | null; website: string | null }) => {
    const site = r.website && siteHost(r.website)
    if (site && site.includes('.')) rows.push({ site, url: `https://${site}`, sourceKind: kind, sourceId: r.id, name: r.name, state: r.state })
  }
  partners.forEach((r) => push('LocalPartnerOrg', r))
  boards.forEach((r) => push('WorkforceBoard', r))
  crm.forEach((r) => push('CrmOrganization', r))
  return rows
}

export interface DiscoveryResult { sites: number; due: number; checked: number; found: number; added: number; newBoards: string[] }

export async function discoverCompetitorBoards(budgetMs = 540_000): Promise<DiscoveryResult> {
  const deadline = Date.now() + budgetMs
  const [sites, probes, tracked, competitors] = await Promise.all([
    loadSites(),
    prisma.competitorBoardProbe.findMany({ select: { site: true, checkedAt: true } }),
    prisma.competitorJobBoard.findMany({ select: { url: true } }),
    prisma.productCompetitor.findMany({ select: { id: true, name: true } }),
  ])
  const trackedHosts = new Set(tracked.map((t) => siteHost(t.url)))
  const due = sitesToCheck(sites.filter((s) => !trackedHosts.has(s.site)), new Map(probes.map((p) => [p.site, p.checkedAt])), RECHECK_MS)
  const competitorFor = (p: BoardPlatform) => competitors.find((c) => PLATFORM_COMPETITOR[p].some((n) => c.name.toLowerCase().includes(n)))?.id
  const res: DiscoveryResult = { sites: sites.length, due: due.length, checked: 0, found: 0, added: 0, newBoards: [] }
  let next = 0
  const worker = async () => {
    while (next < due.length && Date.now() < deadline - FETCH_TIMEOUT_MS * 3) {
      const s = due[next++]
      const hit = await checkSite(s).catch(() => null)
      const root = hit ? boardRoot(hit.boardUrl) : null
      await prisma.competitorBoardProbe.upsert({
        where: { site: s.site },
        create: { site: s.site, sourceKind: s.sourceKind, sourceId: s.sourceId, name: s.name, state: s.state, checkedAt: new Date(), platform: hit?.platform ?? null, boardUrl: root },
        update: { sourceKind: s.sourceKind, sourceId: s.sourceId, name: s.name, state: s.state, checkedAt: new Date(), platform: hit?.platform ?? null, boardUrl: root },
      })
      res.checked++
      if (!hit || !root) continue
      res.found++
      const competitorId = competitorFor(hit.platform)
      if (!competitorId || (await prisma.competitorJobBoard.findUnique({ where: { url: root }, select: { id: true } }))) continue
      const board = await prisma.competitorJobBoard.create({
        data: {
          competitorId, platform: hit.platform, organization: s.name.slice(0, 200), url: root, states: s.state ? [s.state] : [],
          discoveredFrom: s.url, discoveredAt: new Date(),
        },
        select: { id: true },
      })
      res.added++
      res.newBoards.push(root)
      captureServerEvent('cron', 'competitor_board_discovered', { boardId: board.id, platform: hit.platform, url: root, sourceKind: s.sourceKind, sourceId: s.sourceId, state: s.state })
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, worker))
  return res
}
