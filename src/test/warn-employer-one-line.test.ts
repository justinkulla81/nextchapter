import { describe, it, expect, vi, beforeEach } from 'vitest'

const create = vi.hoisted(() => vi.fn(async (_args: { data: { employer: string; normalizedEmployer: string } }) => ({ id: 'n1' })))
const alertNewLayoff = vi.hoisted(() => vi.fn(async (_l: { employer: string }) => false))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({
  prisma: { warnNotice: { create, findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) }, geoPlace: { findMany: vi.fn(async () => []) } },
}))
vi.mock('@/lib/warn/layoff-alert', () => ({ alertNewLayoff, withAlertRun: (fn: () => unknown) => fn() }))
vi.mock('@/lib/warn/layoff-official', () => ({ confirmNewsRecord: vi.fn() }))
vi.mock('@/lib/warn/company-match', () => ({
  loadCompanyIndex: vi.fn(async () => ({})),
  matchOrCreateCompanyForEmployer: vi.fn(async () => ({ companyId: null, status: 'UNMATCHED' })),
}))

import { importLayoffsFyi } from '@/lib/warn/sync'

describe('storing a notice', () => {
  beforeEach(() => vi.clearAllMocks())

  it('stores and alerts on an employer name with a line break as one line', async () => {
    const r = await importLayoffsFyi([{
      company: 'AHS Sherman Medical\r\nCenter', locationHq: 'Dallas', employees: 40, date: new Date().toISOString().slice(0, 10),
      industry: 'Healthcare', source: null, country: 'United States', stage: null,
    }])
    expect(r.created).toBe(1)
    expect(create.mock.calls[0][0].data.employer).toBe('AHS Sherman Medical Center')
    expect(alertNewLayoff.mock.calls[0][0].employer).toBe('AHS Sherman Medical Center')
  })
})
