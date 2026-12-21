import 'server-only'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { parseRobots, robotsAllows } from '@/lib/jobs/employer-site-core'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { EMPLOYER_LINK_SYSTEM, JOB_SOURCE_UNREADABLE, boardOfLink, boardsInPage, cleanJobSourceLink, employerLinkId, type FoundBoard } from './job-source-ask'

// The "Where do you post jobs?" ask, the database and network side (rules in job-source-ask.ts).
// Data use: whether to ask is at most three indexed one-row reads (the stored link by id, the Company by its normalized name, one
// live posting by companyId), on a claim confirmation or a profile view. An answer writes one to six DiscoveredBoard rows and reads
// one careers page (robots.txt first, 8 s, at most 1 MB). A few a day: well under 0.001 GB a day.

const TIMEOUT_MS = 8_000
const MAX_BYTES = 1_000_000

/** Whether to ask: never asked before (no stored link) and no readable job source (no job-system token, no live job we read). */
export async function needsJobSource(employerName: string): Promise<boolean> {
  const key = normalizeOrgName(employerName)
  if (!key) return false
  try {
    const [asked, company] = await Promise.all([
      prisma.discoveredBoard.findUnique({ where: { id: employerLinkId(key) }, select: { id: true } }),
      prisma.company.findUnique({ where: { canonicalNameNormalized: key }, select: { id: true, atsToken: true } }),
    ])
    if (asked) return false
    if (company?.atsToken) return false
    if (company) {
      const live = await prisma.exclusiveJobPosting.findFirst({ where: { companyId: company.id, status: 'approved', archivedAt: null}, select: { id: true } })
      if (live) return false
    }
    return true
  } catch (e) {
    console.error('[job-source-ask] needsJobSource', e)
    return false
  }
}

/** Reads a careers page once, after its robots.txt, for links to a board on a system we read. A block reads as no boards found. */
async function boardsOnPage(url: string): Promise<FoundBoard[]> {
  try {
    const u = new URL(url)
    const robots = await fetch(`${u.protocol}//${u.host}/robots.txt`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
    if (robots?.ok && !robotsAllows(parseRobots((await robots.text()).slice(0, 100_000)), u.pathname + u.search)) return []
    const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!r.ok || !/html/i.test(r.headers.get('content-type') ?? 'text/html')) return []
    const html = Buffer.from(await r.arrayBuffer()).subarray(0, MAX_BYTES).toString('utf8')
    // The page may itself have redirected to a job system ("careers.acme.com" → "acme.wd5.myworkdayjobs.com/Careers").
    const landed = r.url && r.url !== url ? boardOfLink(r.url) : null
    return [...(landed ? [landed] : []), ...boardsInPage(html)].slice(0, 5)
  } catch {
    return []
  }
}

export type JobSourceResult = { ok: true; readable: boolean; message: string } | { ok: false; error: string }

/**
 * Files the employer's answer: each board it leads to becomes a DiscoveredBoard row the automatic readers pick up on their next run,
 * and the link itself is kept (so the employer is not asked again). Nobody on staff is asked to do anything.
 */
export async function fileJobSourceLink(args: { employerName: string; raw: string; via: 'org_claim' | 'member_profile'; distinctId: string; institutionId?: string }): Promise<JobSourceResult> {
  const clean = cleanJobSourceLink(args.raw)
  if (!clean.ok) return { ok: false, error: clean.error }
  const key = normalizeOrgName(args.employerName)
  if (!key) return { ok: false, error: 'We could not match this to a company. Post your jobs directly here.' }
  const direct = boardOfLink(clean.url)
  const boards = direct ? [direct] : await boardsOnPage(clean.url)
  const now = new Date()
  try {
    if (boards.length) {
      await prisma.discoveredBoard.createMany({
        data: boards.map((b) => ({ id: b.id, system: b.system, key: b.key, employer: args.employerName.slice(0, 200), foundIn: args.via, nextReadAt: now })),
        skipDuplicates: true,
      })
    }
    await prisma.discoveredBoard.upsert({
      where: { id: employerLinkId(key) },
      create: { id: employerLinkId(key), system: EMPLOYER_LINK_SYSTEM, key: clean.url, employer: args.employerName.slice(0, 200), status: boards.length ? 'routed' : 'unread', jobs: boards.length, foundIn: args.via, checkedAt: now, nextReadAt: now },
      update: { key: clean.url, status: boards.length ? 'routed' : 'unread', jobs: boards.length, checkedAt: now },
    })
  } catch (e) {
    console.error('[job-source-ask] file', e)
    return { ok: false, error: 'We could not save that just now. Try again in a few minutes.' }
  }
  captureServerEvent(args.distinctId, 'employer_job_source_shared', {
    via: args.via, institutionId: args.institutionId ?? null, readable: boards.length > 0, boards: boards.length, systems: [...new Set(boards.map((b) => b.system))], direct: !!direct,
  })
  return boards.length
    ? { ok: true, readable: true, message: 'Thanks. We read jobs from that system automatically; yours start showing within a day or two.' }
    : { ok: true, readable: false, message: JOB_SOURCE_UNREADABLE }
}
