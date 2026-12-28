import { beforeEach, describe, expect, it, vi } from 'vitest'

// The job crawler's finalize archives the postings a crawl did not find. It is started from outside, so each call leaves a ledger row
// and the watchdog emails when one is refused or none has come for 7 days (2026-12-21).
const db = vi.hoisted(() => ({ count: vi.fn(), create: vi.fn(), record: vi.fn(), exec: vi.fn(), closeAll: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: { exclusiveJobPosting: { count: db.count }, cronRun: { create: db.create }, $executeRaw: db.exec } }))

import { EXTERNAL_JOBS, watchedSchedules } from '@/lib/cron/schedule'
import { assessJob } from '@/lib/cron/health'
import { recordExternalRun } from '@/lib/cron/run'

beforeEach(() => {
  db.count.mockReset()
  db.create.mockReset().mockResolvedValue({})
  db.record.mockReset()
  db.exec.mockReset()
  db.closeAll.mockReset()
})

describe('ncrawl-finalize watch', () => {
  it('is watched with the crons, overdue only after 7 days without a finalize', () => {
    const job = watchedSchedules().find((s) => s.job === 'ncrawl-finalize')!
    expect(job).toEqual(EXTERNAL_JOBS[0])
    expect(job.maxGapMinutes).toBe(7 * 1440)
    const now = new Date('2026-12-27T06:00:00Z')
    expect(assessJob(job, { status: 'OK', startedAt: new Date('2026-12-21T06:00:00Z') }, null, now).health).toBe('healthy')
    expect(assessJob(job, { status: 'OK', startedAt: new Date('2026-12-19T06:00:00Z') }, null, now).health).toBe('overdue')
    expect(assessJob(job, { status: 'FAILED', startedAt: new Date('2026-12-26T06:00:00Z'), error: 'Responded 409' }, null, now).health).toBe('failed')
  })

  it('records a finished external run with its duration, and never throws when the write fails', async () => {
    const startedAt = new Date(Date.now() - 5_000)
    await recordExternalRun('ncrawl-finalize', { status: 'FAILED', startedAt, error: 'Responded 409: Refusing to archive' })
    const data = db.create.mock.calls[0][0].data
    expect(data).toMatchObject({ job: 'ncrawl-finalize', status: 'FAILED', trigger: 'schedule', startedAt, error: 'Responded 409: Refusing to archive' })
    expect(data.durationMs).toBeGreaterThanOrEqual(5_000)
    db.create.mockRejectedValueOnce(new Error('pool'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(recordExternalRun('ncrawl-finalize', { status: 'OK', startedAt })).resolves.toBeUndefined()
  })
})

describe('jobs import finalize', () => {
  it('records a refused finalize as a failed run, and leaves a dry run unrecorded', async () => {
    vi.doMock('@/lib/cron/run', () => ({ recordExternalRun: db.record }))
    process.env.NC_ATS_API_KEY = 'test-import-key-0123456789'
    const { POST } = await import('@/app/api/admin/jobs/import/route')
    const call = (body: unknown) =>
      POST(new Request('https://x/api/admin/jobs/import', { method: 'POST', headers: { authorization: 'Bearer test-import-key-0123456789' }, body: JSON.stringify(body) }) as never)
    db.count.mockResolvedValueOnce(100).mockResolvedValueOnce(90)
    const refused = await call({ finalizeSync: { startedAt: '2026-12-20T00:00:00Z' } })
    expect(refused.status).toBe(409)
    expect(db.record).toHaveBeenCalledWith('ncrawl-finalize', expect.objectContaining({ status: 'FAILED', error: expect.stringContaining('Responded 409: Refusing to archive 90 of 100') }))
    db.record.mockReset()
    db.count.mockResolvedValueOnce(100).mockResolvedValueOnce(10)
    const dry = await call({ finalizeSync: { startedAt: '2026-12-20T00:00:00Z' }, dryRun: true })
    expect(await dry.json()).toEqual({ dryRun: true, wouldArchive: 10, live: 100 })
    expect(db.record).not.toHaveBeenCalled()
  })
})

describe('per-source finalize', () => {
  const key = 'test-import-key-0123456789'
  const load = async () => {
    vi.doMock('@/lib/cron/run', () => ({ recordExternalRun: db.record }))
    vi.doMock('@/lib/companies/job-openings', async (orig) => ({ ...(await orig<object>()), closeArchivedOpenings: db.closeAll }))
    process.env.NC_ATS_API_KEY = key
    const { POST } = await import('@/app/api/admin/jobs/import/route')
    return (body: unknown) =>
      POST(new Request('https://x/api/admin/jobs/import', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) }) as never)
  }

  it('archives only the named sources, holds a small scope to no over-half check, and leaves the full close to the nightly jobs', async () => {
    const call = await load()
    db.count.mockResolvedValueOnce(50).mockResolvedValueOnce(45)
    db.exec.mockResolvedValueOnce(45)
    const res = await call({ finalizeSync: { startedAt: '2026-12-21T00:00:00Z', sourceNames: ['1password', '1password', 'Acme'] } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ archived: 45, live: 5, done: true, sources: 2 })
    expect(db.count.mock.calls[0][0]).toEqual({ where: { addedBy: 'ncrawl', archivedAt: null, sourceName: { in: ['1password', 'Acme'] } } })
    const scoped = db.exec.mock.calls[0].slice(1).find((v: unknown) => (v as { strings?: string[] })?.strings?.join('').includes('"sourceName" = ANY(')) as { values: unknown[] }
    expect(scoped.values).toEqual([['1password', 'Acme']])
    expect(db.closeAll).not.toHaveBeenCalled()
    expect(db.record).toHaveBeenCalledWith('ncrawl-finalize', expect.objectContaining({ status: 'OK' }))
  })

  it('refuses a large scope that would archive over half of it', async () => {
    const call = await load()
    db.count.mockResolvedValueOnce(1000).mockResolvedValueOnce(700)
    const res = await call({ finalizeSync: { startedAt: '2026-12-21T00:00:00Z', sourceNames: ['A', 'B'] } })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('Refusing to archive 700 of 1000 live ncrawl jobs in these 2 sources')
    expect(db.exec).not.toHaveBeenCalled()
  })

  it('answers 400 for a bad or empty source list, without counting anything', async () => {
    const call = await load()
    for (const sourceNames of [[], ['ok', ''], 'Acme', [3]]) {
      const res = await call({ finalizeSync: { startedAt: '2026-12-21T00:00:00Z', sourceNames } })
      expect(res.status).toBe(400)
    }
    expect(db.count).not.toHaveBeenCalled()
  })
})
