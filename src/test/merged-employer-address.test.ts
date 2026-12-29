import { beforeEach, describe, expect, it, vi } from 'vitest'

// The old address of a company merged into another goes to the survivor, not the employer list.
const db = vi.hoisted(() => ({ alias: vi.fn(), one: vi.fn(), many: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/companies/company-alias', () => ({ aliasCompanyId: db.alias }))
vi.mock('@/lib/prisma', () => ({ prisma: { company: { findUnique: db.one, findMany: db.many } } }))

import { resolveEmployerSlug } from '@/lib/seo/employer-pages'

beforeEach(() => { db.alias.mockReset().mockResolvedValue(null); db.one.mockReset(); db.many.mockReset().mockResolvedValue([]) })

describe('resolveEmployerSlug', () => {
  it('follows a merged company to its survivor', async () => {
    db.alias.mockResolvedValue('c1')
    db.one.mockResolvedValue({ id: 'c1', canonicalNameNormalized: 'qualcomm' })
    expect(await resolveEmployerSlug('qualcomm-inc-de')).toBe('qualcomm')
    expect(db.alias).toHaveBeenCalledWith('qualcomm inc de')
  })

  it('still finds the one employer whose name starts with the words', async () => {
    db.many.mockResolvedValue([{ id: 'c2', canonicalNameNormalized: 'tawa inc dba 99 ranch market' }])
    expect(await resolveEmployerSlug('tawa-inc-dba')).toBe('tawa-inc-dba-99-ranch-market')
    db.many.mockResolvedValue([])
    expect(await resolveEmployerSlug('nobody-here')).toBeNull()
  })
})
