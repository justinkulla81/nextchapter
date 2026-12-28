import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ instFind: vi.fn(), resFind: vi.fn(), create: vi.fn(), capture: vi.fn(), notify: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/get-current-user', () => ({ getCurrentUser: async () => null }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: m.capture }))
vi.mock('@/lib/security/rate-limit', () => ({ allowByIp: async () => true, allowByTarget: async () => true, HOUR_MS: 3_600_000, DAY_MS: 86_400_000, RATE_LIMITED_MESSAGE: 'slow down' }))
vi.mock('@/lib/newcomers/store', () => ({
  isMissingTable: (e: { code?: string }) => e?.code === 'P2021' || e?.code === 'P2022',
  isMissingColumn: (e: { code?: string }) => e?.code === 'P2022',
  notifyOrgOfIntro: m.notify,
}))
vi.mock('@/lib/prisma', () => ({
  prisma: { institution: { findUnique: m.instFind }, newcomerResource: { findFirst: m.resFind }, newcomerIntroRequest: { create: m.create } },
}))

import { applyNewcomerIncentiveAction, requestNewcomerIntroAction } from './actions'

const input = { name: 'Sam Rivera', email: 'nctest1@example.com', note: 'Moving in spring', fromCbsa: '16980', website: '' }

beforeEach(() => {
  vi.clearAllMocks()
  m.instFind.mockResolvedValue({ id: 'org1', name: 'One Louisville', programBrandName: null, enabledFeatures: { heldFeatures: { newcomerApplyThrough: true } } })
  m.create.mockResolvedValue({ id: 'req1' })
  m.notify.mockResolvedValue(undefined)
})

describe('apply through the organization', () => {
  it('only for a published item that takes applications, and lands as an application with a reply target', async () => {
    m.resFind.mockResolvedValue({ id: 'res1', title: 'Remote grant' })
    const r = await applyNewcomerIncentiveAction('one-lou', 'res1', { ...input, answers: { work: 'remote', housing: 'buy', field: 'technology', household: '4+' } })
    expect(r.ok).toBe(true)
    expect(r.message).toMatch(/program decides/)
    expect(m.resFind.mock.calls[0][0].where).toEqual({ id: 'res1', institutionId: 'org1', active: true, acceptsApplications: true })
    const data = m.create.mock.calls[0][0].data
    expect(data).toMatchObject({ kind: 'application', resourceId: 'res1', resourceTitle: 'Remote grant', track: 'remote', fromCbsa: '16980', email: 'nctest1@example.com' })
    expect(data.answers).toEqual({ work: 'remote', housing: 'buy', field: 'technology', household: '4+' })
    expect(data.replyBy.getTime()).toBeGreaterThan(Date.now())
    expect(m.capture).toHaveBeenCalledWith('newcomer-intro:req1', 'newcomer_application_sent', expect.objectContaining({ orgId: 'org1', resourceId: 'res1', track: 'remote' }))
    expect(m.notify).toHaveBeenCalledWith(expect.objectContaining({ kind: 'application', track: 'remote' }))
  })
  it('is on hold unless the organization turned it on (held-features.ts), writing nothing', async () => {
    m.instFind.mockResolvedValue({ id: 'org1', name: 'One Louisville', programBrandName: null, enabledFeatures: {} })
    m.resFind.mockResolvedValue({ id: 'res1', title: 'Remote grant' })
    const r = await applyNewcomerIncentiveAction('one-lou', 'res1', input)
    expect(r.ok).toBe(false)
    expect(m.resFind).not.toHaveBeenCalled()
    expect(m.create).not.toHaveBeenCalled()
  })
  it('refuses an item that is hidden or not taking applications, writing nothing', async () => {
    m.resFind.mockResolvedValue(null)
    const r = await applyNewcomerIncentiveAction('one-lou', 'res1', input)
    expect(r.ok).toBe(false)
    expect(m.create).not.toHaveBeenCalled()
  })
})

describe('introductions', () => {
  it('carry the answers and the remote track; a local job is its own track', async () => {
    await requestNewcomerIntroAction('one-lou', { ...input, answers: { work: 'local_job' } })
    expect(m.create.mock.calls[0][0].data).toMatchObject({ kind: 'intro', track: 'local_job', resourceId: null })
    expect(m.capture).toHaveBeenCalledWith('newcomer-intro:req1', 'newcomer_intro_requested', expect.objectContaining({ track: 'local_job', answered: true }))
  })
  it('before the part-2 SQL an introduction is still stored, without the new columns', async () => {
    m.create.mockRejectedValueOnce({ code: 'P2022' }).mockResolvedValueOnce({ id: 'req2' })
    const r = await requestNewcomerIntroAction('one-lou', input)
    expect(r.ok).toBe(true)
    expect(m.create.mock.calls[1][0].data).not.toHaveProperty('kind')
  })
  it('a bot that fills the hidden field is thanked and nothing is stored', async () => {
    expect((await requestNewcomerIntroAction('one-lou', { ...input, website: 'spam.example' })).ok).toBe(true)
    expect(m.create).not.toHaveBeenCalled()
  })
})
