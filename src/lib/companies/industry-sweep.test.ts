import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findMany: vi.fn(), update: vi.fn() }))
const ai = vi.hoisted(() => ({ group: vi.fn(), single: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: { company: db } }))
vi.mock('@/lib/market/company-industry', () => ({ INDUSTRY_GROUP_SIZE: 20, resolveIndustryGroup: ai.group, resolveCompanyIndustry: ai.single }))

import { sweepCompanyIndustries } from './industry-sweep'

const companies = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Company ${i}` }))

describe('sweepCompanyIndustries', () => {
  beforeEach(() => vi.resetAllMocks())

  it('asks in groups and asks again, alone, only for names a group left blank', async () => {
    db.findMany.mockResolvedValue(companies(45))
    ai.group.mockImplementation(async (names: string[]) => new Map(names.filter((n) => n !== 'Company 3' && n !== 'Company 30').map((n) => [n, 'Insurance'])))
    ai.single.mockImplementation(async (name: string) => ({ bucket: name === 'Company 3' ? 'Legal Services' : null, source: 'llm' }))
    const r = await sweepCompanyIndustries({ limit: 45, deadlineMs: 60_000 })
    expect(ai.group).toHaveBeenCalledTimes(3)
    expect(ai.single.mock.calls.map((c) => c[0]).sort()).toEqual(['Company 3', 'Company 30'])
    expect(r).toMatchObject({ attempted: 45, filled: 44, unrecognised: 1, errors: 0 })
    expect(db.update.mock.calls.find((c) => c[0].where.id === 'c30')![0].data).not.toHaveProperty('industry')
  })

  it('leaves a failed group unchecked so a later run retries it', async () => {
    db.findMany.mockResolvedValue(companies(5))
    ai.group.mockRejectedValue(new Error('rate limit'))
    const r = await sweepCompanyIndustries({ limit: 5, deadlineMs: 60_000 })
    expect(r).toMatchObject({ errors: 5, filled: 0 })
    expect(db.update).not.toHaveBeenCalled()
    expect(ai.single).not.toHaveBeenCalled()
  })
})
