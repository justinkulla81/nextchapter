import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  job: {
    findMany: vi.fn(async (_args: unknown) => [] as unknown[]),
    updateMany: vi.fn(async (_args: unknown) => ({ count: 0 })),
    createMany: vi.fn(async (args: { data: unknown[] }) => ({ count: args.data.length })),
  },
  skip: {
    findMany: vi.fn(async (_args: unknown) => [] as unknown[]),
    deleteMany: vi.fn(async (_args: unknown) => ({ count: 0 })),
  },
  raw: vi.fn(async (..._args: unknown[]) => 0),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { exclusiveJobPosting: db.job, feedSkip: db.skip, $executeRaw: db.raw } }))
vi.mock('@/lib/companies/posting-company', () => ({ linkPostingsToCompanies: async () => new Map() }))
vi.mock('@/lib/jobs/reader-health', () => ({ recordReaderRead: async () => undefined }))
vi.mock('@/lib/jobs/employer-coverage', () => ({ recordRegionCoverage: async () => undefined }))

import {
  NATIONAL_MAX_FETCH, NATIONAL_MIN_JOBS, nationalCandidates, nationalShard, neogovJobNumber, pickFetch, sitemapComplete, sitemapJobsFromKeys, sweepOwnRows,
} from '@/lib/jobs/neogov-national-rules'
import { fileNationalRelay, planNationalRelay } from '@/lib/jobs/neogov-national-relay'
import { NATIONAL_RELAY_BOARD, neogovListBoards, neogovRelayBoards, relayListedUrls } from '@/lib/jobs/neogov-relay'
import { neogovPlaceListUrl, neogovUrl } from '@/lib/jobs/regional-ats-core'

const J = 'https://www.governmentjobs.com/jobs/'

/** A sitemap's worth of keys: `n` jobs, numbered from 5,000,000, every one a budget analyst. */
const keys = (n: number, title = 'budget-analyst') => Array.from({ length: n }, (_, i) => `${5_000_000 + i}-0/${title}`)

describe('national NEOGOV rules', () => {
  it('reads the runner’s keys, dropping anything that is not a job key', () => {
    const jobs = sitemapJobsFromKeys(['5571539-0/director', '5571539-0/director', 'category/finance-jobs', 'x/../y', 42, '87244-1/a-b'])
    expect(jobs).toEqual([
      { id: '5571539-0', url: `${J}5571539-0/director`, title: 'director' },
      { id: '87244-1', url: `${J}87244-1/a-b`, title: 'a b' },
    ])
    expect(sitemapJobsFromKeys('nope')).toEqual([])
  })

  it('numbers a job the same under the sitemap and an agency page, and shards by the number', () => {
    expect(neogovJobNumber(`${J}5571539-0/director`)).toBe(5571539)
    expect(neogovJobNumber('https://www.governmentjobs.com/careers/louisvilleky/jobs/5571539/director')).toBe(5571539)
    expect(neogovJobNumber('https://www.governmentjobs.com/careers/mdotmd/jobs/5543513-0')).toBe(5543513)
    expect(neogovJobNumber('5571539-0')).toBe(5571539)
    expect(neogovJobNumber('https://www.governmentjobs.com/category/x')).toBeNull()
    expect(nationalShard('5571539-0')).toBe(5571539 % 7)
  })

  it('takes a sitemap as whole only when it ended and lists enough jobs', () => {
    const big = sitemapJobsFromKeys(keys(NATIONAL_MIN_JOBS))
    expect(sitemapComplete(big, true)).toBe(true)
    expect(sitemapComplete(big, false)).toBe(false)
    expect(sitemapComplete(big.slice(1), true)).toBe(false)
  })

  it('looks at the day’s seventh only, titles that pass the screen, newest first; every job falls on exactly one day', () => {
    const jobs = sitemapJobsFromKeys([...keys(14), '5000030-0/custodian-i', '5000031-0/police-officer'])
    const byDay = [0, 1, 2, 3, 4, 5, 6].map((d) => nationalCandidates(jobs, d))
    expect(byDay.flat().length).toBe(14) // custodian and police officer are not fetched
    expect(new Set(byDay.flat().map((j) => j.id)).size).toBe(14)
    for (const [d, list] of byDay.entries()) {
      expect(list.length).toBe(2)
      for (const j of list) expect(nationalShard(j.id)).toBe(d)
      expect(neogovJobNumber(list[0].id)!).toBeGreaterThan(neogovJobNumber(list[1].id)!)
    }
  })

  it('asks only for jobs nobody holds, no relay board owns, and not held under an agency page, up to the cap', () => {
    const c = sitemapJobsFromKeys(['5000006-0/a', '5000005-0/b', '5000004-0/c', '5000003-0/d', '5000002-0/e'])
    const held = new Set([`${J}5000006-0/a`])
    const skipped = new Set([`${J}5000005-0/b`]) // a metro listed it, or we turned it down this month
    const agency = new Set([5000004]) // Louisville Metro Government's own page holds it
    expect(pickFetch(c, held, skipped, agency)).toEqual([`${J}5000003-0/d`, `${J}5000002-0/e`])
    expect(pickFetch(c, held, skipped, agency, 1)).toEqual([`${J}5000003-0/d`])
    expect(NATIONAL_MAX_FETCH).toBeLessThanOrEqual(700)
  })

  it('confirms and reopens the day’s share of its own rows, closes any that left, and holds back a mass close', () => {
    const day = 5000000 % 7
    const rows = [
      { id: 'open-listed-today', url: `${J}5000000-0/a`, archivedAt: null, closeReason: null },
      { id: 'open-listed-other-day', url: `${J}5000001-0/b`, archivedAt: null, closeReason: null },
      { id: 'expired-listed-today', url: `${J}5000007-0/c`, archivedAt: new Date(), closeReason: 'expired' },
      { id: 'removed-listed-today', url: `${J}5000014-0/d`, archivedAt: new Date(), closeReason: 'removed' },
      { id: 'open-gone', url: `${J}5000002-0/e`, archivedAt: null, closeReason: null },
    ]
    const listed = new Set([`${J}5000000-0/a`, `${J}5000001-0/b`, `${J}5000007-0/c`, `${J}5000014-0/d`])
    expect(sweepOwnRows(rows, listed, day)).toEqual({ confirm: ['open-listed-today'], revive: ['expired-listed-today'], archive: ['open-gone'], archiveHeld: false })
    const many = Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, url: `${J}${6_000_000 + i}-0/x`, archivedAt: null, closeReason: null }))
    expect(sweepOwnRows(many, new Set(), day)).toMatchObject({ archive: [], archiveHeld: true })
  })
})

describe('national NEOGOV relay: plan and file', () => {
  beforeEach(() => {
    for (const f of [db.job.findMany, db.skip.findMany]) { f.mockReset(); f.mockResolvedValue([]) }
    db.job.updateMany.mockClear(); db.job.createMany.mockClear(); db.skip.deleteMany.mockClear(); db.raw.mockClear()
  })

  it('changes nothing and fetches nothing from a short, cut-off or failed sitemap', async () => {
    for (const input of [
      { keys: keys(100), closed: true, day: 0 },
      { keys: keys(NATIONAL_MIN_JOBS), closed: false, day: 0 },
      { keys: [], closed: false, day: 0, failure: { url: 'https://www.governmentjobs.com/sitemap.xml', status: 0 } },
    ]) {
      const plan = await planNationalRelay(input)
      expect(plan).toMatchObject({ complete: false, fetch: [], confirmed: 0, archived: 0 })
    }
    expect(db.job.findMany).not.toHaveBeenCalled()
    expect(db.job.updateMany).not.toHaveBeenCalled()
  })

  it('closes only its own rows, and skips jobs held under any source or listed by a relay board', async () => {
    const day = 5000000 % 7
    const all = keys(NATIONAL_MIN_JOBS)
    // The day's share, newest first: the top one held (filed by the metro relay), the next listed by a metro board, the third held
    // under Louisville's agency page.
    const top = all.filter((k) => nationalShard(k.split('/')[0]) === day).reverse().map((k) => `${J}${k}`)
    db.job.findMany.mockImplementation(async (args: unknown) => {
      const where = (args as { where: Record<string, unknown> }).where
      if (where.addedBy === 'neogov_feed') return [{ id: 'mine-gone', url: `${J}4000000-0/old`, archivedAt: null, closeReason: null }]
      const inList = (where.url as { in?: string[] }).in
      if (inList) return inList.filter((u) => u === top[0]).map((url) => ({ url }))
      return [{ url: `https://www.governmentjobs.com/careers/louisvilleky/jobs/${neogovJobNumber(top[2])}/budget-analyst` }]
    })
    db.skip.findMany.mockImplementation(async (args: unknown) => {
      const inList = ((args as { where: { url: { in?: string[] } } }).where.url).in
      return inList ? inList.filter((u) => u === top[1]).map((url) => ({ url })) : []
    })
    const plan = await planNationalRelay({ keys: all, closed: true, day })
    expect(plan.complete).toBe(true)
    expect(plan.archived).toBe(1)
    expect(plan.fetch.slice(0, 2)).toEqual([top[3], top[4]])
    expect(plan.fetch.length).toBe(NATIONAL_MAX_FETCH)
    for (const u of plan.fetch) expect(nationalShard(u)).toBe(day)
    // The own-row read and the close are both limited to this feed's rows.
    const ownRead = db.job.findMany.mock.calls.map((c) => (c[0] as { where: Record<string, unknown> }).where).find((w) => w.addedBy)
    expect(ownRead).toMatchObject({ addedBy: 'neogov_feed' })
    const close = db.job.updateMany.mock.calls.map((c) => c[0] as { where: Record<string, unknown>; data: Record<string, unknown> }).find((c) => c.data.archivedAt)
    expect(close?.where).toMatchObject({ id: { in: ['mine-gone'] }, addedBy: 'neogov_feed' })
  })

  it('files kept jobs as neogov_feed rows through the feeds’ screen and notes the rest', async () => {
    const ld = (title: string, employer = 'City of Raleigh') => `<script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting', title, hiringOrganization: { name: employer }, employmentType: 'FULL_TIME', datePosted: new Date().toISOString(),
      description: 'Plan and manage the city budget. Requires a bachelor degree and five years of experience.',
      jobLocation: { address: { addressLocality: 'Raleigh', addressRegion: 'NC' } },
    })}</script>`
    const res = await fileNationalRelay({
      [`${J}5000000-0/senior-budget-analyst`]: ld('Senior Budget Analyst'),
      [`${J}5000001-0/custodian`]: ld('Custodian'),
      [`${J}5000002-0/none`]: '<p>no data</p>',
      'https://evil.example.com/jobs/1-0/x': ld('Senior Budget Analyst'),
    })
    expect(res).toMatchObject({ received: 3, parsed: 2, created: 1, skippedByScreen: 1, noPosting: 1 })
    const row = (db.job.createMany.mock.calls[0][0] as { data: Record<string, unknown>[] }).data[0]
    expect(row).toMatchObject({ addedBy: 'neogov_feed', sourceName: 'NEOGOV', url: `${J}5000000-0/senior-budget-analyst`, locationState: 'NC' })
    expect(db.raw).toHaveBeenCalledTimes(1)
  })
})

describe('NEOGOV relay boards with the national sitemap', () => {
  it('reads the national sitemap every day, after the day’s metro and agency boards', () => {
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      const boards = neogovRelayBoards(d)
      expect(boards.at(-1)).toBe(NATIONAL_RELAY_BOARD)
      expect(boards.filter((b) => b.id === 'national').length).toBe(1)
      expect(boards.length).toBe(neogovListBoards(d).length + 1)
    }
  })

  it('the runner finds the job keys in a sitemap and knows a cut-off one', async () => {
    const { sitemapKeys, sitemapClosed } = await import('../../scripts/neogov-relay/run.mjs')
    const xml = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://www.governmentjobs.com/category/accounting-and-finance-jobs</loc></url>
  <url><loc>https://www.governmentjobs.com/jobs/5571539-0/director</loc></url>
  <url><loc>https://www.governmentjobs.com/jobs/5575561-0/fiscal-assistant-</loc></url>
</urlset>
`
    expect(sitemapKeys(xml, NATIONAL_RELAY_BOARD.jobLink)).toEqual(['5571539-0/director', '5575561-0/fiscal-assistant-'])
    expect(sitemapJobsFromKeys(sitemapKeys(xml, NATIONAL_RELAY_BOARD.jobLink)).length).toBe(2)
    expect(sitemapClosed(xml)).toBe(true)
    expect(sitemapClosed(xml.slice(0, 200))).toBe(false)
  })

  it('a metro’s listed jobs (its towns, part-time included) are what it owns; an incomplete list owns nothing', async () => {
    const item = (id: string, title: string, location: string, type = 'Full-Time') => `<li class="job-item" data-job-id="${id}" data-job-title="${title}" data-job-employer="Wake County" data-job-location="${location}" role="presentation">
    <h3><a class="job-details-link" href="/jobs/${id}/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}">${title}</a></h3>
    <div class="primaryInfo job-organization">Wake County</div><div class="primaryInfo"><span class="job-location">${location}</span></div>
    <div class="primaryInfo"> ${type} | $70,000.00 Annually </div></li>`
    const list = (total: number) => `<span id="jobs-found" class="sr-only">${total} jobs found. Page 1.</span><ul>${[
      item('1-1', 'Budget Analyst', 'Raleigh, NC'), item('4-1', 'Program Manager', 'Raleigh, NC', 'Part-Time'), item('5-1', 'Civil Engineer', 'Durham, NC'),
    ].join('\n')}</ul>`
    const end = '<div class="job-search-no-results-container">No jobs</div>'
    const p1 = neogovPlaceListUrl({ location: 'Raleigh, NC', miles: 30 }, 1)
    const p2 = neogovPlaceListUrl({ location: 'Raleigh, NC', miles: 30 }, 2)
    expect(await relayListedUrls('metro:39580', { [p1]: list(3), [p2]: end })).toEqual([neogovUrl('1-1/budget-analyst'), neogovUrl('4-1/program-manager')])
    expect(await relayListedUrls('metro:39580', { [p1]: list(40), [p2]: end })).toBeNull()
  })
})
