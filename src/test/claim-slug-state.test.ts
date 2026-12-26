import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ crmOrganization: { findMany: vi.fn(), findUnique: vi.fn() } }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))

import { claimSlugWithoutState } from '@/lib/org-claims/org'

const CANON = 'workforce1 career center bronx hunts point'
const SLUG = 'workforce1-career-center-bronx-hunts-point'

describe('claimSlugWithoutState', () => {
  beforeEach(() => {
    db.crmOrganization.findMany.mockResolvedValue([{ id: 'o1', name: 'Workforce1', canonicalNameNormalized: CANON, emailDomain: null, orgTypes: [] }])
    db.crmOrganization.findUnique.mockResolvedValue({ usState: null, hqRegion: 'NY' })
  })
  it('drops the state when the organization is in it', async () => {
    expect(await claimSlugWithoutState(`${SLUG}-ny`)).toBe(SLUG)
  })
  it('stays a 404 for another state, a non-state ending or no organization', async () => {
    expect(await claimSlugWithoutState(`${SLUG}-nj`)).toBeNull()
    expect(await claimSlugWithoutState(`${SLUG}-zz`)).toBeNull()
    db.crmOrganization.findMany.mockResolvedValue([])
    expect(await claimSlugWithoutState(`${SLUG}-ny`)).toBeNull()
  })
})
