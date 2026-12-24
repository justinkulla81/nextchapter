// Regression (2026-12-23): Employers › Members on the workforce demo timed out at 300 s. companyPostingIds had a bare
// `addedBy = 'employer:<id>'` branch in its OR; addedBy has no index, so each call was a sequential scan of ExclusiveJobPosting
// (16-20 s), once per member employer, on every render of the relocation network section.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ jobs: vi.fn(), company: vi.fn(), members: vi.fn() }))

vi.mock('@/lib/prisma', () => ({
  prisma: { exclusiveJobPosting: { findMany: m.jobs }, company: { findUnique: m.company }, memberCompany: { findMany: m.members } },
}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/email/send-org-draft', () => ({ sendOrgDraftEmail: vi.fn() }))

import { companyPostingIds, companyPostingWhere, moverInterest } from '@/lib/workforce/relocation-network-server'

// Columns of ExclusiveJobPosting with a plain btree index (pg_indexes, 2026-12-23).
const INDEXED = ['postedThroughInstitutionId', 'institutionScopeId', 'companyId', 'id']

// A branch is index-backed when it pins an indexed column itself, or every branch of its own OR does.
function indexed(branch: Record<string, unknown>): boolean {
  if (INDEXED.some((k) => typeof branch[k] === 'string')) return true
  const or = branch.OR as Record<string, unknown>[] | undefined
  return !!or?.length && or.every(indexed)
}

beforeEach(() => {
  vi.clearAllMocks()
  m.jobs.mockResolvedValue([{ id: 'j1' }])
  m.company.mockResolvedValue({ id: 'co1' })
})

describe('companyPostingWhere', () => {
  it.each([
    { employerProfileId: 'ep1', dir: 'co1' },
    { employerProfileId: 'ep1', dir: null },
    { employerProfileId: null, dir: 'co1' },
    { employerProfileId: null, dir: null },
  ])('every OR branch uses an index (%o)', ({ employerProfileId, dir }) => {
    const where = companyPostingWhere('org1', { name: 'Copperleaf Financial', employerProfileId }, dir)
    expect(where.OR.length).toBeGreaterThan(0)
    for (const b of where.OR) expect(indexed(b as Record<string, unknown>)).toBe(true)
  })

  it('still finds the jobs the employer posted for the organization, public or for the group only', () => {
    const where = companyPostingWhere('org1', { name: 'Copperleaf Financial', employerProfileId: 'ep1' }, null)
    expect(where.OR[0]).toEqual({ addedBy: 'employer:ep1', OR: [{ postedThroughInstitutionId: 'org1' }, { institutionScopeId: 'org1' }] })
  })
})

describe('companyPostingIds', () => {
  it('sends an index-backed where to the database', async () => {
    expect(await companyPostingIds('org1', { name: 'Copperleaf Financial', employerProfileId: 'ep1' })).toEqual(['j1'])
    const { where, take } = m.jobs.mock.calls[0][0]
    expect(take).toBe(500)
    for (const b of where.OR) expect(indexed(b)).toBe(true)
  })
})

describe('moverInterest', () => {
  it('reads no jobs when the organization has no movers', async () => {
    m.members.mockResolvedValue([{ id: 'mc1', name: 'Copperleaf Financial', employerProfileId: 'ep1' }])
    const period = { from: new Date('2026-11-01T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') }
    const rows = await moverInterest('org1', [], period, (k) => k)
    expect(rows).toHaveLength(1)
    expect(m.jobs).not.toHaveBeenCalled()
  })
})
