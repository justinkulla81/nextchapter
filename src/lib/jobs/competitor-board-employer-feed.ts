import 'server-only'
import { prisma } from '@/lib/prisma'
import { runBoardFeed, type BoardFeedResult } from '@/lib/jobs/gov-board-feed'
import type { BoardAdapter } from '@/lib/jobs/gov-board-core'
import { decodeEntities, htmlToText, USER_AGENT, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { boardPrefix, fetchDetail, jobUrl, listBoard, worthFetching, yearlyPayFrom, type WorkdayBoard, type WorkdayListing } from '@/lib/jobs/gov-workday-core'
import { detailUkg, listUkg, ukgLocation, ukgUrl, type UkgBoard } from '@/lib/jobs/gov-ukg-core'
import { detailOracle, listOracle, oracleUrl, type OracleBoard } from '@/lib/jobs/gov-oracle-core'
import { statesFromLocation } from '@/lib/pay/market-pay'
import type { JobSystem } from '@/lib/vision/competitor-boards-core'

// Weekly (competitor-boards cron, after the board read). The employers listed on competitors' job boards (Findem/Getro, Cavuno,
// JBoard; competitor-boards.ts), read from each employer's OWN job system, never from the competitor's copy. A job is kept only
// when it is located in a state the competitor board covers, so a national employer on a Michigan chamber board brings its
// Michigan jobs, not all of them. Same import screen and title filter as every other feed (runBoardFeed, worthFetching).
//
// Database per run: one read of the identified employers (a few hundred rows, ~200 B each), then per employer board one url-prefix
// range read of our rows (id, url, archivedAt, addedBy, ~150 B a row), and the new rows written.

const ADDED_BY = 'competitor_board_feed'

type Local = { employer: string; place: string; states: string[] }

const inStates = (location: string | null | undefined, states: string[]) => statesFromLocation(location).states.some((s) => states.includes(s))

async function getJson(url: string, timeoutMs = 20_000): Promise<unknown | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

function posting(employer: string, title: string, location: string, text: string, postedAt: string | number | null | undefined, timeType?: string | null): FeedPosting {
  const description = text
  const pay = yearlyPayFrom(description)
  const posted = postedAt != null ? new Date(postedAt) : null
  return {
    title: decodeEntities(title).trim(),
    employer,
    location,
    state: statesFromLocation(location).states[0] ?? null,
    description,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : null,
    employmentType: /full/i.test(timeType ?? '') ? 'full_time' : /part/i.test(timeType ?? '') ? 'part_time' : null,
    salaryMin: pay?.min ?? null,
    salaryMax: pay?.max ?? null,
  }
}

const base = { addedBy: ADDED_BY, sourceCategory: 'employer', knownFromAnySource: true, worth: worthFetching }

/** Only jobs whose detail is located in the board's states; the list filter lets through what it cannot judge. */
function localOnly<B extends Local>(a: BoardAdapter<B>): BoardAdapter<B> {
  return { ...a, detail: async (b, p) => { const d = await a.detail(b, p); return d && inStates(d.location, b.states) ? d : null } }
}

const workday = (boards: (WorkdayBoard & Local)[]): BoardAdapter<WorkdayBoard & Local> => localOnly({
  ...base,
  sourceName: 'Workday',
  boards,
  prefix: boardPrefix,
  urlOf: (b, p) => jobUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listBoard(b, deadline)
    const near = posts.filter((p) => inStates(p.locationsText, b.states) || /^\d+ locations$/i.test(p.locationsText ?? ''))
    return { posts: near.map((p) => ({ key: p.externalPath, title: p.title, data: p })), complete }
  },
  detail: async (b, p) => fetchDetail(b, p.data as WorkdayListing),
})

type GhJob = { id: number; title: string; location?: { name?: string }; content?: string; updated_at?: string }
const greenhouse = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Greenhouse',
  boards,
  prefix: (b) => `https://job-boards.greenhouse.io/${b.token}/`,
  urlOf: (b, p) => `https://job-boards.greenhouse.io/${b.token}/jobs/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${b.token}/jobs?content=true`)) as { jobs?: GhJob[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    return { posts: d.jobs.filter((j) => inStates(j.location?.name, b.states)).map((j) => ({ key: String(j.id), title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as GhJob
    return posting(b.employer, j.title, j.location?.name ?? b.place, htmlToText(decodeEntities(j.content ?? '')), j.updated_at)
  },
})

type AshbyJob = { id: string; title: string; location?: string; descriptionHtml?: string; publishedAt?: string; employmentType?: string }
const ashby = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Ashby',
  boards,
  prefix: (b) => `https://jobs.ashbyhq.com/${b.token}/`,
  urlOf: (b, p) => `https://jobs.ashbyhq.com/${b.token}/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.token)}`)) as { jobs?: AshbyJob[] } | null
    if (!d?.jobs) return { posts: [], complete: false }
    return { posts: d.jobs.filter((j) => inStates(j.location, b.states)).map((j) => ({ key: j.id, title: j.title, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as AshbyJob
    return posting(b.employer, j.title, j.location ?? b.place, htmlToText(j.descriptionHtml ?? ''), j.publishedAt, j.employmentType)
  },
})

type LeverJob = { id: string; text: string; categories?: { location?: string; commitment?: string }; descriptionPlain?: string; lists?: { text?: string; content?: string }[]; additionalPlain?: string; createdAt?: number }
const lever = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'Lever',
  boards,
  prefix: (b) => `https://jobs.lever.co/${b.token}/`,
  urlOf: (b, p) => `https://jobs.lever.co/${b.token}/${p.key}`,
  list: async (b) => {
    const d = (await getJson(`https://api.lever.co/v0/postings/${b.token}?mode=json`)) as LeverJob[] | null
    if (!Array.isArray(d)) return { posts: [], complete: false }
    return { posts: d.filter((j) => inStates(j.categories?.location, b.states)).map((j) => ({ key: j.id, title: j.text, data: j })), complete: true }
  },
  detail: async (b, p) => {
    const j = p.data as LeverJob
    const lists = (j.lists ?? []).map((l) => `${l.text ?? ''}\n${htmlToText(l.content ?? '')}`).join('\n')
    const text = [j.descriptionPlain ?? '', lists, j.additionalPlain ?? ''].filter(Boolean).join('\n').trim()
    return posting(b.employer, j.text, j.categories?.location ?? b.place, text, j.createdAt, j.categories?.commitment)
  },
})

type SrListing = { id: string; name: string; location?: { city?: string; region?: string; fullLocation?: string }; releasedDate?: string; typeOfEmployment?: { label?: string } }
type SrDetail = { jobAd?: { sections?: Record<string, { title?: string; text?: string }> } }
const srLocation = (l: SrListing['location']) => l?.fullLocation ?? [l?.city, l?.region].filter(Boolean).join(', ')
const smartRecruiters = (boards: (Local & { token: string })[]): BoardAdapter<Local & { token: string }> => localOnly({
  ...base,
  sourceName: 'SmartRecruiters',
  boards,
  prefix: (b) => `https://jobs.smartrecruiters.com/${b.token}/`,
  urlOf: (b, p) => `https://jobs.smartrecruiters.com/${b.token}/${p.key}`,
  list: async (b, deadline) => {
    const posts: { key: string; title: string; data: SrListing }[] = []
    for (let offset = 0; ; offset += 100) {
      if (Date.now() > deadline) return { posts, complete: false }
      const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.token)}/postings?limit=100&offset=${offset}`)) as { totalFound?: number; content?: SrListing[] } | null
      if (!d?.content) return { posts, complete: false }
      for (const j of d.content) if (inStates(srLocation(j.location), b.states)) posts.push({ key: j.id, title: j.name, data: j })
      if (d.content.length < 100 || offset + 100 >= (d.totalFound ?? 0)) return { posts, complete: true }
    }
  },
  detail: async (b, p) => {
    const j = p.data as SrListing
    const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(b.token)}/postings/${j.id}`)) as SrDetail | null
    if (!d?.jobAd?.sections) return null
    const text = Object.values(d.jobAd.sections).map((s) => [s.title, htmlToText(s.text ?? '')].filter(Boolean).join('\n')).join('\n').trim()
    return posting(b.employer, j.name, srLocation(j.location) || b.place, text, j.releasedDate, j.typeOfEmployment?.label)
  },
})

const ukg = (boards: (UkgBoard & Local)[]): BoardAdapter<UkgBoard & Local> => localOnly({
  ...base,
  sourceName: 'UKG',
  boards,
  prefix: (b) => ukgUrl(b, ''),
  urlOf: (b, p) => ukgUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listUkg(b, deadline)
    return { posts: posts.filter((p) => inStates(ukgLocation(p.data as Parameters<typeof ukgLocation>[0]), b.states)), complete }
  },
  detail: detailUkg,
})

const oracle = (boards: (OracleBoard & Local)[]): BoardAdapter<OracleBoard & Local> => localOnly({
  ...base,
  sourceName: 'Oracle Recruiting',
  boards,
  prefix: (b) => oracleUrl(b, ''),
  urlOf: (b, p) => oracleUrl(b, p.key),
  list: async (b, deadline) => {
    const { posts, complete } = await listOracle(b, deadline)
    return { posts: posts.filter((p) => inStates((p.data as { PrimaryLocation?: string }).PrimaryLocation, b.states)), complete }
  },
  detail: detailOracle,
})

export interface EmployerBoardsBySystem {
  workday: (WorkdayBoard & Local)[]
  greenhouse: (Local & { token: string })[]
  lever: (Local & { token: string })[]
  ashby: (Local & { token: string })[]
  smartrecruiters: (Local & { token: string })[]
  ukg: (UkgBoard & Local)[]
  oracle: (OracleBoard & Local)[]
}

/**
 * The employer boards to read, one per (system, key) however many competitor boards list the employer, with the union of
 * those boards' states. Pure, so the grouping is tested without a database.
 */
export function groupEmployerBoards(rows: { name: string; system: string | null; systemKey: string | null; states: string[] }[]): EmployerBoardsBySystem {
  const merged = new Map<string, { system: JobSystem; key: string; name: string; states: Set<string> }>()
  for (const r of rows) {
    if (!r.system || !r.systemKey || r.states.length === 0) continue
    const id = `${r.system}|${r.systemKey}`
    const m = merged.get(id) ?? { system: r.system as JobSystem, key: r.systemKey, name: r.name, states: new Set<string>() }
    r.states.forEach((s) => m.states.add(s))
    merged.set(id, m)
  }
  const out: EmployerBoardsBySystem = { workday: [], greenhouse: [], lever: [], ashby: [], smartrecruiters: [], ukg: [], oracle: [] }
  for (const m of merged.values()) {
    const states = [...m.states].sort()
    const local: Local = { employer: m.name, place: 'United States', states }
    const k = m.key.split('|')
    switch (m.system) {
      case 'workday': if (k.length === 2) out.workday.push({ host: k[0], site: k[1], ...local }); break
      case 'greenhouse': out.greenhouse.push({ token: m.key, ...local }); break
      case 'lever': out.lever.push({ token: m.key, ...local }); break
      case 'ashby': out.ashby.push({ token: m.key, ...local }); break
      case 'smartrecruiters': out.smartrecruiters.push({ token: m.key, ...local }); break
      case 'ukg': if (k.length === 3) out.ukg.push({ host: k[0], tenant: k[1], guid: k[2], ...local }); break
      case 'oracle': if (k.length === 2) out.oracle.push({ host: k[0], site: k[1], ...local }); break
      default: break
    }
  }
  return out
}

export type CompetitorEmployerFeedResult = Record<keyof EmployerBoardsBySystem, BoardFeedResult>

/** Reads every identified employer's own job system (about 4 minutes at most). */
export async function runCompetitorBoardEmployerFeed(): Promise<CompetitorEmployerFeedResult> {
  const rows = await prisma.competitorBoardEmployer.findMany({
    where: { jobCount: { gt: 0 }, system: { in: ['workday', 'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'ukg', 'oracle'] } },
    select: { name: true, system: true, systemKey: true, board: { select: { states: true } } },
    take: 5000,
  })
  const g = groupEmployerBoards(rows.map((r) => ({ name: r.name, system: r.system, systemKey: r.systemKey, states: r.board.states })))
  const small = { listBudgetMs: 40_000, totalBudgetMs: 70_000, maxNew: 200 }
  const [greenhouseR, leverR, ashbyR, smartR, ukgR, oracleR] = await Promise.all([
    runBoardFeed(greenhouse(g.greenhouse), small),
    runBoardFeed(lever(g.lever), small),
    runBoardFeed(ashby(g.ashby), small),
    runBoardFeed(smartRecruiters(g.smartrecruiters), { ...small, listBudgetMs: 60_000, totalBudgetMs: 90_000, maxNew: 300 }),
    runBoardFeed(ukg(g.ukg), small),
    runBoardFeed(oracle(g.oracle), small),
  ])
  const workdayR = await runBoardFeed(workday(g.workday), { listBudgetMs: 70_000, totalBudgetMs: 120_000, maxNew: 400 })
  return { workday: workdayR, greenhouse: greenhouseR, lever: leverR, ashby: ashbyR, smartrecruiters: smartR, ukg: ukgR, oracle: oracleR }
}
