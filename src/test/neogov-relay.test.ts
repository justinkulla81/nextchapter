import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  findMany: vi.fn(async (_args: unknown) => [] as unknown[]),
  updateMany: vi.fn(async (_args: unknown) => ({ count: 0 })),
  createMany: vi.fn(async (args: { data: unknown[] }) => ({ count: args.data.length })),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { exclusiveJobPosting: db } }))
vi.mock('@/lib/companies/posting-company', () => ({ linkPostingsToCompanies: async () => new Map() }))
vi.mock('@/lib/jobs/reader-health', () => ({ recordReaderRead: async () => undefined }))
vi.mock('@/lib/jobs/employer-coverage', () => ({ recordRegionCoverage: async () => undefined }))

import { listNeogovPlace, neogovPlaceListUrl, neogovUrl, parseNeogovSearchPage, type NeogovPlaceBoard } from '@/lib/jobs/regional-ats-core'
import { metroBoards, metroNeogovBoards, metrosForRelayDay, NEOGOV_RELAY_DAY, NEOGOV_RELAY_DAYS, principalCity } from '@/lib/jobs/metro-boards'
import { METROS } from '@/lib/jobs/metro-region'
import { metroNeogovAdapter, metroRows, neogovListBoards, neogovRelayBoards } from '@/lib/jobs/neogov-relay'
import { planBoardFeed, runBoardFeed } from '@/lib/jobs/gov-board-feed'

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')
const LIST = fixture('neogov-place-list.html') // two jobs of a Raleigh search, as the site lists them (2026-12-31)
const EMPTY = fixture('neogov-place-list-empty.html') // the page after the last
const raleigh: NeogovPlaceBoard = { employer: 'Raleigh area public employers (NEOGOV)', place: 'Raleigh, NC', location: 'Raleigh, NC', miles: 30 }
const far = Date.now() + 60_000

/** A search page of the given jobs, in the site's markup. */
function page(total: number, jobs: { id: string; title: string; location: string; type?: string }[]): string {
  const items = jobs.map((j) => `<li class="job-item" data-job-id="${j.id}" data-job-title="${j.title}" data-job-employer="Wake County" data-job-location="${j.location}" role="presentation">
    <h3><a class="job-details-link" href="/jobs/${j.id}/${j.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}">${j.title}</a></h3>
    <div class="primaryInfo job-organization">Wake County</div>
    <div class="primaryInfo"><span class="job-location">${j.location}</span></div>
    <div class="primaryInfo"> ${j.type ?? 'Full-Time'} | $70,000.00 Annually </div></li>`)
  return `<span id="jobs-found" class="sr-only">${total} jobs found. Page 1.</span><ul>${items.join('\n')}</ul>`
}

describe('NEOGOV place search', () => {
  it('reads each job, the total, and the page after the last', () => {
    const p = parseNeogovSearchPage(LIST)
    expect(p?.total).toBe(2)
    expect(p?.end).toBe(false)
    expect(p?.jobs.map((j) => [j.id, j.title, j.location])).toEqual([
      ['87244-1', 'Advanced Practice Provider III/ Child Health', 'Louisburg, NC'],
      ['5457170-0', 'After School Counselor - Cedar Fork Community Center', 'Cedar Fork Community Center, NC'],
    ])
    expect(p?.jobs[1].schedule).toMatch(/part-time/i)
    expect(parseNeogovSearchPage(EMPTY)).toEqual({ jobs: [], total: null, end: true })
    expect(parseNeogovSearchPage('<html>Service unavailable</html>')).toBeNull()
  })

  it('reads sorted by title, and is complete only at a total above zero', async () => {
    expect(neogovPlaceListUrl(raleigh, 3)).toBe('https://www.governmentjobs.com/jobs?location=Raleigh%2C%20NC&distance=30&sort=PositionTitle&isDescendingSort=false&page=3')
    const pages: Record<string, string> = { [neogovPlaceListUrl(raleigh, 1)]: LIST, [neogovPlaceListUrl(raleigh, 2)]: EMPTY }
    const ok = await listNeogovPlace(raleigh, far, async (u) => pages[u] ?? null, 0)
    expect(ok.complete).toBe(true)
    expect(ok.posts.map((p) => p.key)).toEqual(['87244-1/advanced-practice-provider-iii-child-health', '5457170-0/after-school-counselor-cedar-fork-community-center'])
    // Short of the total, a failed page, an error page, or a search that lists nothing: never complete.
    const short = LIST.replace('2 jobs found', '39 jobs found')
    expect((await listNeogovPlace(raleigh, far, async (u) => (u.endsWith('page=1') ? short : EMPTY), 0)).complete).toBe(false)
    expect((await listNeogovPlace(raleigh, far, async (u) => (u.endsWith('page=1') ? LIST : null), 0)).complete).toBe(false)
    expect((await listNeogovPlace(raleigh, far, async (u) => (u.endsWith('page=1') ? LIST : '<html>Busy</html>'), 0)).complete).toBe(false)
    expect((await listNeogovPlace(raleigh, far, async () => EMPTY, 0)).complete).toBe(false)
  })
})

describe('metro NEOGOV boards and days', () => {
  it('moves every metro’s NEOGOV search off the app servers’ feed, none for Louisville', () => {
    expect(metroBoards('39580').neogov).toEqual([])
    expect(metroNeogovBoards('39580')).toEqual([{ employer: 'Raleigh area public employers (NEOGOV)', place: 'Raleigh, NC', location: 'Raleigh, NC', miles: 30, public: true }])
    expect(metroNeogovBoards('31140')).toEqual([])
    expect(metroNeogovBoards('00000')).toEqual([])
    expect(principalCity({ name: 'Urban Honolulu, HI' })).toEqual({ city: 'Honolulu', state: 'HI' })
    expect(principalCity({ name: 'Winston-Salem, NC' })).toEqual({ city: 'Winston-Salem', state: 'NC' })
  })

  it('reads every metro but Louisville on exactly one day, with days of about the same size', () => {
    const others = METROS.filter((m) => m.cbsa !== '31140')
    expect(NEOGOV_RELAY_DAY.size).toBe(others.length)
    const byDay = Array.from({ length: NEOGOV_RELAY_DAYS }, (_, d) => metrosForRelayDay(d))
    expect(byDay.flat().sort()).toEqual(others.map((m) => m.cbsa).sort())
    const pop = byDay.map((cbsas) => cbsas.reduce((s, c) => s + (METROS.find((m) => m.cbsa === c)?.population ?? 0), 0))
    for (const p of pop) expect(p).toBeGreaterThan(0)
    // New York alone is a large share; the greedy deal keeps every other day within reach of it.
    expect(Math.max(...pop) / Math.min(...pop)).toBeLessThan(1.6)
  })

  it('lists the day’s boards: Louisville’s agency pages on Tuesdays only, each metro once a week', () => {
    expect(neogovRelayBoards(2).filter((b) => b.id.startsWith('agency:')).map((b) => b.id)).toEqual(['agency:louisvilleky', 'agency:louisvillemsd'])
    for (const d of [0, 1, 3, 4, 5, 6]) expect(neogovRelayBoards(d).some((b) => b.id.startsWith('agency:'))).toBe(false)
    const metros = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => neogovListBoards(d)).filter((b) => b.id.startsWith('metro:'))
    expect(new Set(metros.map((b) => b.id)).size).toBe(metros.length)
    expect(metros.length).toBe(METROS.length - 1)
    const r = metros.find((b) => b.id === 'metro:39580')
    expect(r?.lists).toEqual([{ url: 'https://www.governmentjobs.com/jobs?location=Raleigh%2C%20NC&distance=30&sort=PositionTitle&isDescendingSort=false&page=', maxPages: 250 }])
    expect(jobKeysOf(LIST, r!.jobLink)).toEqual(['87244-1/advanced-practice-provider-iii-child-health', '5457170-0/after-school-counselor-cedar-fork-community-center'])
    const agency = neogovListBoards(2).find((b) => b.id === 'agency:louisvilleky')
    expect(agency?.lists[0].url).toMatch(/agency=louisvilleky&sort=PositionTitle&isDescendingSort=false&page=$/)
  })
})

const jobKeysOf = (html: string, link: string) => [...new Set([...html.matchAll(new RegExp(link, 'g'))].map((m) => `${m[1]}/${m[2]}`))]

describe('metro NEOGOV relay: plan and file', () => {
  beforeEach(() => { db.findMany.mockReset(); db.findMany.mockResolvedValue([]); db.updateMany.mockClear(); db.createMany.mockClear() })

  const jobs = [
    { id: '1-1', title: 'Budget Analyst', location: 'Raleigh, NC' },
    { id: '2-1', title: 'Senior Planner', location: 'Cary, NC' },
    { id: '3-1', title: 'Custodian', location: 'Raleigh, NC' }, // not worth fetching
    { id: '4-1', title: 'Program Manager', location: 'Raleigh, NC', type: 'Part-Time' }, // part-time
    { id: '5-1', title: 'Civil Engineer', location: 'Durham, NC' }, // another metro (Durham-Chapel Hill)
    { id: '6-1', title: 'GIS Analyst', location: 'Garner, NC' }, // already on the board
  ]
  const url = (j: (typeof jobs)[number]) => neogovUrl(`${j.id}/${j.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
  const lists = { [neogovPlaceListUrl({ location: 'Raleigh, NC', miles: 30 }, 1)]: page(jobs.length, jobs), [neogovPlaceListUrl({ location: 'Raleigh, NC', miles: 30 }, 2)]: EMPTY }

  it('asks for the job pages of new, worth-fetching, full-time jobs in the metro only', async () => {
    const rows = vi.fn(async (_c: string, urls: string[]) => urls.filter((u) => u === url(jobs[5])).map((u) => ({ id: 'held', url: u, archivedAt: null, addedBy: 'ncrawl' })))
    const a = metroNeogovAdapter('39580', async (u) => lists[u] ?? null, rows)!
    const plan = await planBoardFeed(a, { listBudgetMs: 10_000, maxNew: 60 })
    expect(plan.complete).toBe(true)
    expect(plan.fetch).toEqual([url(jobs[0]), url(jobs[1])])
    // Listed in the metro and not part-time: the four Raleigh-area jobs; Durham's belongs to its own metro.
    expect(rows.mock.calls[0][1].sort()).toEqual([url(jobs[0]), url(jobs[1]), url(jobs[2]), url(jobs[5])].sort())
    expect((await planBoardFeed(a, { listBudgetMs: 10_000, maxNew: 1 })).fetch).toEqual([url(jobs[0])])
  })

  it('files nothing and archives nothing from an incomplete list', async () => {
    const short = { ...lists, [neogovPlaceListUrl({ location: 'Raleigh, NC', miles: 30 }, 1)]: page(40, jobs) }
    const gone = vi.fn(async () => [{ id: 'mine', url: neogovUrl('9-1/old-job'), archivedAt: null, addedBy: 'metro_neogov_feed' }])
    const a = metroNeogovAdapter('39580', async (u) => short[u] ?? null, gone)!
    expect((await planBoardFeed(a, { listBudgetMs: 10_000, maxNew: 60 })).complete).toBe(false)
    const res = await runBoardFeed(a, { listBudgetMs: 10_000, totalBudgetMs: 10_000, maxNew: 60 })
    expect(res.boardsRead).toBe(0)
    expect(gone).not.toHaveBeenCalled()
    expect(db.updateMany).not.toHaveBeenCalled()
    expect(db.createMany).not.toHaveBeenCalled()
  })

  it('archives only its own rows of this metro that left the list', async () => {
    db.findMany.mockImplementation(async (args: unknown) => {
      const where = (args as { where: { url?: { in?: string[] }; addedBy?: string } }).where
      if (where.url?.in) return []
      return [
        { id: 'r1', url: neogovUrl('8-1/left-raleigh'), archivedAt: null, addedBy: 'metro_neogov_feed', locationCity: 'Raleigh', locationState: 'NC' },
        { id: 'c1', url: neogovUrl('7-1/charlotte-job'), archivedAt: null, addedBy: 'metro_neogov_feed', locationCity: 'Charlotte', locationState: 'NC' },
      ]
    })
    const rows = await metroRows('39580', [url(jobs[0])])
    expect(rows.map((r) => r.id)).toEqual(['r1'])
    const ownQuery = db.findMany.mock.calls.map((c) => (c[0] as { where: Record<string, unknown> }).where).find((w) => w.addedBy)
    expect(ownQuery).toMatchObject({ addedBy: 'metro_neogov_feed', archivedAt: null, locationState: { in: ['NC'] } })
  })
})

describe('NEOGOV relay runner, place search', () => {
  it('sends a compacted search page that parses the same', async () => {
    const { compact } = await import('../../scripts/neogov-relay/run.mjs')
    const raw = fixture('neogov-place-list.html')
    expect(compact(raw).length).toBeLessThan(raw.length)
    expect(parseNeogovSearchPage(compact(raw))).toEqual(parseNeogovSearchPage(raw))
    expect(parseNeogovSearchPage(compact(EMPTY))).toEqual({ jobs: [], total: null, end: true })
  })
})
