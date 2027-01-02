import { beforeEach, describe, expect, it, vi } from 'vitest'

// The jobs report's NEOGOV reader on the GitHub relay (src/lib/jobs/jobsreport-neogov-relay.ts): its rules, its plan and file
// phases against a mocked database, how it rides on the national relay, and the runner's fetch order.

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
  exec: vi.fn(async (..._args: unknown[]) => 0),
  query: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
  unsafe: vi.fn(async (_sql: string) => 0),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: { exclusiveJobPosting: db.job, feedSkip: db.skip, $executeRaw: db.exec, $queryRaw: db.query, $executeRawUnsafe: db.unsafe },
}))
vi.mock('@/lib/companies/posting-company', () => ({ linkPostingsToCompanies: async () => new Map() }))
vi.mock('@/lib/jobs/reader-health', () => ({ recordReaderRead: async () => undefined }))
vi.mock('@/lib/jobs/employer-coverage', () => ({ recordRegionCoverage: async () => undefined }))

import {
  REPORT_MAX_FETCH, reportFetch, reportJobFromUrl, reportPid, reportSweep,
} from '@/lib/jobs/jobsreport-neogov-rules'
import { fileJobsReportNeogov, planJobsReportNeogov } from '@/lib/jobs/jobsreport-neogov-relay'
import { fileNationalRelay, planNationalRelay } from '@/lib/jobs/neogov-national-relay'
import { NATIONAL_MIN_JOBS, nationalShard, sitemapJobsFromKeys } from '@/lib/jobs/neogov-national-rules'

const J = 'https://www.governmentjobs.com/jobs/'
/** The SQL text of a tagged-template call's first argument. */
const sqlOf = (call: unknown[]) => {
  const first = call[0] as { strings?: string[] } | string[]
  return (Array.isArray(first) ? first : first.strings ?? []).join('?')
}
const ld = (title: string, employer = 'City of Raleigh') => `<script type="application/ld+json">${JSON.stringify({
  '@type': 'JobPosting', title, hiringOrganization: { name: employer }, employmentType: 'FULL_TIME', datePosted: new Date().toISOString(),
  description: 'Plan and manage the city budget.', jobLocation: { address: { addressLocality: 'Raleigh', addressRegion: 'NC' } },
})}</script>`

describe('jobs report NEOGOV rules', () => {
  it('reads a job page url as the sitemap id and title, and nothing else', () => {
    expect(reportJobFromUrl(`${J}5571539-0/budget-analyst`)).toEqual({ id: '5571539-0', title: 'budget analyst' })
    expect(reportJobFromUrl('https://www.governmentjobs.com/careers/louisvilleky/jobs/5571539/x')).toBeNull()
    expect(reportPid('5571539-0')).toBe('us-neogov:neogov-national:5571539-0')
  })

  it('sees the day’s share of listed rows and any row that had missed, and closes at the second miss in a row', () => {
    const day = 5000000 % 7
    const row = (n: number, missed = 0) => ({ posting_id: reportPid(`${n}-0`), missed_runs: missed })
    const rows = [row(5000000), row(5000001), row(5000002, 1), row(5000003, 0), row(5000004, 1)]
    const listed = new Set([rows[0], rows[1], rows[2]].map((r) => r.posting_id))
    const s = reportSweep(rows, listed, day)
    expect(s.seen).toEqual([rows[0].posting_id, rows[2].posting_id])
    expect(s.missed).toEqual([rows[3].posting_id, rows[4].posting_id])
    expect(s.closing).toEqual([rows[4].posting_id])
    // A second read the same day counts no second miss.
    expect(reportSweep(rows, listed, day, false)).toMatchObject({ missed: [], closing: [] })
  })

  it('asks for the day’s relevant titles it does not hold open, entry level included, not those the board fetches', () => {
    const day = 5000000 % 7
    const jobs = sitemapJobsFromKeys([
      '5000000-0/budget-analyst', '5000007-0/junior-accountant', '5000014-0/senior-budget-analyst', '5000021-0/custodian',
      '5000028-0/program-coordinator-i', '5000001-0/budget-analyst',
    ])
    const open = new Set([reportPid('5000014-0')])
    const out = reportFetch(jobs, day, open, new Set([`${J}5000000-0/budget-analyst`]))
    expect(out).toEqual([`${J}5000028-0/program-coordinator-i`, `${J}5000007-0/junior-accountant`])
    expect(reportFetch(jobs, day, open, new Set(), 1)).toEqual([`${J}5000028-0/program-coordinator-i`])
  })
})

describe('jobs report NEOGOV reader: plan and file', () => {
  beforeEach(() => {
    for (const f of [db.job.findMany, db.skip.findMany]) { f.mockReset(); f.mockResolvedValue([]) }
    db.job.updateMany.mockClear(); db.job.createMany.mockClear(); db.skip.deleteMany.mockClear()
    db.exec.mockClear(); db.unsafe.mockClear(); db.query.mockReset(); db.query.mockResolvedValue([])
  })

  it('sweeps open rows, counts misses in one statement per batch and answers the extra pages', async () => {
    const day = 5000000 % 7
    const jobs = sitemapJobsFromKeys(Array.from({ length: 30 }, (_, i) => `${5000000 + i}-0/budget-analyst`))
    db.query.mockImplementation(async (...args: unknown[]) => {
      const sql = sqlOf(args)
      if (sql.includes('from jobsreport_run')) return []
      if (sql.includes('insert into jobsreport_run')) return [{ run_id: BigInt(7) }]
      if (sql.includes('from jobsreport_posting')) return [
        { posting_id: reportPid('5000000-0'), missed_runs: 0 },
        { posting_id: reportPid('4000000-0'), missed_runs: 1 },
        { posting_id: reportPid('4000001-0'), missed_runs: 0 },
      ]
      return []
    })
    const plan = await planJobsReportNeogov(jobs, day, [`${J}5000007-0/budget-analyst`])
    expect(plan).toMatchObject({ runId: '7', seen: 1, missed: 2, closed: 1 })
    // The day's share is 5000000, 5000007, 5000014, 5000021, 5000028: held, the board's, and three new ones, newest first.
    expect(plan.fetch).toEqual([`${J}5000028-0/budget-analyst`, `${J}5000021-0/budget-analyst`, `${J}5000014-0/budget-analyst`])
    const statements = db.exec.mock.calls.map(sqlOf)
    expect(statements.filter((s) => s.includes('missed_runs = coalesce')).length).toBe(1)
    // A backlog row (not seen for over 14 days) closes on its last_seen date, not today.
    expect(statements.find((s) => s.includes('missed_runs = coalesce'))).toContain("when last_seen < now() - interval '14 days' then last_seen")
    expect(statements.every((s) => !s.includes('ExclusiveJobPosting'))).toBe(true)
  })

  it('inserts relevant pages it does not hold open, skips the rest, and tags the new rows', async () => {
    db.query.mockImplementation(async (...args: unknown[]) => {
      const sql = sqlOf(args)
      if (sql.includes('select posting_id from jobsreport_posting')) return [{ posting_id: reportPid('5000001-0') }]
      if (sql.includes('from jobsreport_run')) return [{ run_id: BigInt(7) }]
      if (sql.includes('insert into jobsreport_posting')) return [{ inserted: true }]
      return []
    })
    db.unsafe.mockResolvedValue(1)
    const res = await fileJobsReportNeogov({
      [`${J}5000000-0/junior-accountant`]: ld('Junior Accountant'),
      [`${J}5000001-0/budget-analyst`]: ld('Budget Analyst'),
      [`${J}5000002-0/custodian`]: ld('Custodian'),
      [`${J}5000003-0/program-manager`]: '<p>gone</p>',
    })
    expect(res).toMatchObject({ offered: 4, relevant: 3, held: 1, inserted: 1, reopened: 0, noPosting: 1, tagged: 1 })
    const insert = db.query.mock.calls.find((c) => sqlOf(c).includes('insert into jobsreport_posting'))
    expect(sqlOf(insert!)).toContain('where jobsreport_posting.closed_at is not null')
    expect(db.unsafe).toHaveBeenCalledTimes(1)
  })
})

describe('the national relay carries the jobs report', () => {
  beforeEach(() => {
    for (const f of [db.job.findMany, db.skip.findMany]) { f.mockReset(); f.mockResolvedValue([]) }
    db.job.createMany.mockClear(); db.exec.mockClear(); db.query.mockReset(); db.query.mockResolvedValue([])
  })

  it('touches no report row from a broken sitemap', async () => {
    const plan = await planNationalRelay({ keys: [], closed: false, day: 0, failure: { url: 'https://www.governmentjobs.com/sitemap.xml', status: 0 } })
    expect(plan).toMatchObject({ complete: false, reportFetch: [] })
    expect(db.query).not.toHaveBeenCalled()
  })

  it('answers the report’s extra pages beside the board’s, and the board’s plan survives a report failure', async () => {
    const day = 5000000 % 7
    const keys = Array.from({ length: NATIONAL_MIN_JOBS }, (_, i) => `${5_000_000 + i}-0/junior-accountant`)
    db.query.mockImplementation(async (...args: unknown[]) => {
      const sql = sqlOf(args)
      if (sql.includes('insert into jobsreport_run')) return [{ run_id: BigInt(9) }]
      return []
    })
    const plan = await planNationalRelay({ keys, closed: true, day })
    expect(plan.complete).toBe(true)
    expect(plan.reportFetch.length).toBe(REPORT_MAX_FETCH)
    for (const u of plan.reportFetch) { expect(plan.fetch).not.toContain(u); expect(nationalShard(u)).toBe(day) }

    db.query.mockRejectedValue(new Error('down'))
    const again = await planNationalRelay({ keys, closed: true, day })
    expect(again.fetch.length).toBeGreaterThan(0)
    expect(again.reportFetch).toEqual([])
    expect(again.report?.note).toContain('jobs report not updated')
  })

  it('files only the board’s pages on the board and offers every page to the report', async () => {
    db.query.mockImplementation(async (...args: unknown[]) => {
      const sql = sqlOf(args)
      if (sql.includes('from jobsreport_run')) return [{ run_id: BigInt(7) }]
      if (sql.includes('insert into jobsreport_posting')) return [{ inserted: true }, { inserted: true }]
      return []
    })
    const boardUrl = `${J}5000000-0/senior-budget-analyst`
    const reportUrl = `${J}5000001-0/junior-accountant`
    const res = await fileNationalRelay({ [boardUrl]: ld('Senior Budget Analyst'), [reportUrl]: ld('Junior Accountant') }, new Date(), [boardUrl])
    expect(res.received).toBe(1)
    const rows = (db.job.createMany.mock.calls[0][0] as { data: { url: string }[] }).data
    expect(rows.map((r) => r.url)).toEqual([boardUrl])
    expect(res.report).toMatchObject({ offered: 2, relevant: 2, inserted: 2 })
  })
})

describe('NEOGOV relay runner: fetch order', () => {
  it('fetches the board’s pages first, then the report’s, each once', async () => {
    const { fetchQueue } = await import('../../scripts/neogov-relay/run.mjs')
    expect(fetchQueue(['a', 'b'], ['b', 'c'])).toEqual([{ url: 'a', board: true }, { url: 'b', board: true }, { url: 'c', board: false }])
    expect(fetchQueue(['a'])).toEqual([{ url: 'a', board: true }])
  })
})
