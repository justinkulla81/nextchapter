import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { parseRobots, robotsAllows } from '@/lib/jobs/employer-site-core'
import { isMissingTable } from './store'
import { LINK_CHECKS_KEY, LINK_TIMEOUT_MS, brokenLinkTodo, judgeLink, linkDue, looksLikeBotCheck, readLinkChecks, retryAsGet, type LinkCheck, type LinkChecks, type Probe } from './link-check'

// The link check, monthly per item (weekly job), of every published newcomer item (rules in link-check.ts). One HEAD (a GET when the site refuses HEAD)
// per published item with a url, after one robots.txt read per host, one request at a time with a short pause between, so no site
// sees more than a handful of requests from us a month. Results go in each organization's enabledFeatures.newcomerLinkChecks
// (one atomic jsonb_set per organization: no new table, and nothing else in enabledFeatures is touched).
//
// Data use per run (weekly; each item is asked monthly): at most 2,000 published items × ~150 B (id, organization, url) = ~0.3 MB, and one small write per
// organization. Network: at most 2,000 HEAD requests and one robots.txt per host. Well under 0.001 GB a day.

const MAX_ITEMS = 2_000
const PAUSE_MS = 500
const BUDGET_MS = 240_000

const today = (d: Date) => d.toISOString().slice(0, 10)

async function probe(url: string, robots: Map<string, ReturnType<typeof parseRobots> | null>): Promise<Probe> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { kind: 'dns' } // not an address at all: as good as broken
  }
  if (!/^https?:$/.test(u.protocol)) return { kind: 'network' }
  if (!robots.has(u.host)) {
    try {
      const r = await fetch(`${u.protocol}//${u.host}/robots.txt`, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow', signal: AbortSignal.timeout(LINK_TIMEOUT_MS) })
      robots.set(u.host, r.ok ? parseRobots((await r.text()).slice(0, 100_000)) : null)
    } catch (e) {
      if (isDnsError(e)) return { kind: 'dns' }
      robots.set(u.host, null)
    }
  }
  const rules = robots.get(u.host)
  if (rules && !robotsAllows(rules, u.pathname + u.search)) return { kind: 'robots' }
  const ask = async (method: 'HEAD' | 'GET') => {
    const r = await fetch(url, { method, headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(LINK_TIMEOUT_MS) })
    if (method === 'GET') await r.body?.cancel().catch(() => {})
    return r
  }
  try {
    let r = await ask('HEAD')
    if (retryAsGet(r.status)) r = await ask('GET')
    const blocked = r.status === 403 || r.status === 429 || r.status === 503
    return { kind: 'status', status: r.status, botCheck: blocked && looksLikeBotCheck(r.headers) }
  } catch (e) {
    return isDnsError(e) ? { kind: 'dns' } : { kind: 'network' }
  }
}

function isDnsError(e: unknown): boolean {
  const cause = (e as { cause?: { code?: string } } | null)?.cause
  return cause?.code === 'ENOTFOUND'
}

/** Checks every published item's link that is due (not checked in RECHECK_DAYS). Safe to repeat: a second run finds nothing due. */
export async function runNewcomerLinkChecks(now = new Date()) {
  const started = Date.now()
  const out = { orgs: 0, checked: 0, broken: 0, checkByHand: 0, stoppedAtBudget: false, tableMissing: false }
  let items: { id: string; institutionId: string; url: string | null }[]
  try {
    items = await prisma.newcomerResource.findMany({ where: { active: true, url: { not: null } }, select: { id: true, institutionId: true, url: true }, orderBy: { institutionId: 'asc' }, take: MAX_ITEMS })
  } catch (e) {
    if (isMissingTable(e)) return { ...out, tableMissing: true }
    throw e
  }
  const byOrg = new Map<string, typeof items>()
  for (const i of items) byOrg.set(i.institutionId, [...(byOrg.get(i.institutionId) ?? []), i])
  const robots = new Map<string, ReturnType<typeof parseRobots> | null>()
  for (const [institutionId, list] of byOrg) {
    if (Date.now() - started > BUDGET_MS) {
      out.stoppedAtBudget = true
      break
    }
    const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
    const prev = readLinkChecks(inst?.enabledFeatures)
    const next: LinkChecks = {}
    const due = list.filter((i) => linkDue(prev[i.id], now))
    if (!due.length) continue
    for (const item of due) {
      if (Date.now() - started > BUDGET_MS) {
        out.stoppedAtBudget = true
        break
      }
      const verdict = judgeLink(await probe(item.url!, robots), prev[item.id])
      next[item.id] = { on: today(now), ...verdict }
      out.checked++
      if (verdict.v === 'broken') out.broken++
      if (verdict.v === 'check_by_hand') out.checkByHand++
      await new Promise((r) => setTimeout(r, PAUSE_MS))
    }
    // Items not reached this run keep last month's verdict; items no longer published drop out.
    const keep = Object.fromEntries(list.filter((i) => !next[i.id] && prev[i.id]).map((i) => [i.id, prev[i.id]]))
    const merged = { ...keep, ...next }
    await prisma.$executeRaw`
      UPDATE "Institution" SET "enabledFeatures" = jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), ${`{${LINK_CHECKS_KEY}}`}::text[], ${JSON.stringify(merged)}::jsonb, true)
      WHERE id = ${institutionId}`
    out.orgs++
    const broken = Object.values(next).filter((c) => c.v === 'broken').length
    captureServerEvent(`org:${institutionId}`, 'newcomer_links_checked', { institutionId, checked: Object.keys(next).length, broken, checkByHand: Object.values(next).filter((c) => c.v === 'check_by_hand').length })
  }
  return out
}

/**
 * For the organization's to-do list: one to-do per published item whose link may be broken. Reads the item titles for the ids the
 * stored checks flag (at most 50, by primary key); nothing when none is flagged.
 */
export async function brokenNewcomerLinkTodos(institutionId: string, enabledFeatures: unknown, href: string) {
  const checks = readLinkChecks(enabledFeatures)
  const ids = Object.entries(checks).filter(([, c]) => c.v === 'broken').map(([id]) => id).slice(0, 50)
  if (!ids.length) return []
  const rows = await prisma.newcomerResource.findMany({ where: { id: { in: ids }, institutionId, active: true }, select: { id: true, title: true }, take: 50 }).catch(() => [])
  return rows.map((r) => brokenLinkTodo(r, checks[r.id] as LinkCheck, href))
}
