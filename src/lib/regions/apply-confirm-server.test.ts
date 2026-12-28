import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  homepageLead: { findUnique: vi.fn() },
  candidateProfile: { findUnique: vi.fn() },
  boardApplyAsk: { findMany: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  trackedJob: { findMany: vi.fn() },
  employerProfile: { findUnique: vi.fn(), findMany: vi.fn() },
  institutionMember: { findMany: vi.fn() },
  employerProfileView: { createMany: vi.fn(), findMany: vi.fn() },
  institution: { findUnique: vi.fn() },
}))
const cookieJar = vi.hoisted(() => ({ names: [] as string[] }))
const auth = vi.hoisted(() => ({ userId: null as string | null }))
const events = vi.hoisted(() => [] as { event: string; props: Record<string, unknown> }[])

vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('next/headers', () => ({ cookies: async () => ({ getAll: () => cookieJar.names.map((name) => ({ name, value: 'x' })) }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: auth.userId ? { id: auth.userId } : null } }) } }) }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: (_id: string, event: string, props: Record<string, unknown>) => events.push({ event, props }) }))

import { answerSubscriberAsk, knownClicker, memberAsks, recordDossierViews, subscriberToken, syncMemberAnswer } from './apply-confirm-server'
import { makeToken } from './apply-confirm-tokens'

const UA = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36'

beforeAll(() => {
  process.env.LINK_SIGNING_SECRET = process.env.LINK_SIGNING_SECRET || 'test-secret'
})
beforeEach(() => {
  vi.clearAllMocks()
  cookieJar.names = []
  auth.userId = null
  events.length = 0
})

describe('who clicked Apply', () => {
  it('ignores crawlers and bots entirely', async () => {
    cookieJar.names = ['sb-abc-auth-token']
    auth.userId = 'u1'
    db.candidateProfile.findUnique.mockResolvedValue({ id: 'c1', isSampleData: false })
    expect(await knownClicker(null, 'Googlebot/2.1 (+http://www.google.com/bot.html)')).toBeNull()
    expect(db.candidateProfile.findUnique).not.toHaveBeenCalled()
  })
  it('a signed-in member, read only when a session cookie is there', async () => {
    expect(await knownClicker(null, UA)).toBeNull()
    cookieJar.names = ['sb-abc-auth-token']
    auth.userId = 'u1'
    db.candidateProfile.findUnique.mockResolvedValue({ id: 'c1', isSampleData: false })
    expect(await knownClicker(null, UA)).toEqual({ candidateId: 'c1' })
  })
  it('a confirmed, subscribed alert subscriber from their email token; never an unsubscribed one or a forged token', async () => {
    const t = subscriberToken('lead_123456')
    db.homepageLead.findUnique.mockResolvedValue({ kind: 'region_job_alert', confirmedAt: new Date(), unsubscribedAt: null })
    expect(await knownClicker(t, UA)).toEqual({ leadId: 'lead_123456' })
    db.homepageLead.findUnique.mockResolvedValue({ kind: 'region_job_alert', confirmedAt: new Date(), unsubscribedAt: new Date() })
    expect(await knownClicker(t, UA)).toBeNull()
    db.homepageLead.findUnique.mockResolvedValue({ kind: 'region_job_alert', confirmedAt: null, unsubscribedAt: null })
    expect(await knownClicker(t, UA)).toBeNull()
    expect(await knownClicker(`lead_999999.${t.split('.')[1]}.${t.split('.')[2]}`, UA)).toBeNull()
  })
})

describe('the member’s asks', () => {
  it('skips jobs already answered or logged in My jobs', async () => {
    const at = new Date(Date.now() - 2 * 86_400_000)
    db.boardApplyAsk.findMany.mockResolvedValue([
      { id: 'a1', postingId: 'p1', title: 'Engineer', companyName: 'Acme', lastClickedAt: at, askedAt: null, answer: null, trackedJobId: 't1', institutionId: 'i1', leadId: null },
      { id: 'a2', postingId: 'p2', title: 'Chemist', companyName: 'Beta', lastClickedAt: at, askedAt: null, answer: null, trackedJobId: 't2', institutionId: 'i1', leadId: null },
    ])
    db.trackedJob.findMany.mockResolvedValue([
      { id: 't1', sourceId: 'p1', promptAnswer: null, jobPostingId: null, appliedVia: null, dismissedAt: null },
      { id: 't2', sourceId: 'p2', promptAnswer: 'applied', jobPostingId: 'jp', appliedVia: 'prompt', dismissedAt: null },
    ])
    expect(await memberAsks('c1')).toEqual([{ askId: 'a1', trackedJobId: 't1', title: 'Engineer', companyName: 'Acme' }])
  })
  it('a Yes on My jobs answers the board ask and fires the event; a No never overrides a Yes', async () => {
    db.boardApplyAsk.findMany.mockResolvedValue([{ id: 'a1', postingId: 'p1', institutionId: 'i1' }])
    await syncMemberAnswer('c1', ['p1'], 'applied')
    expect(db.boardApplyAsk.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a1'] } }, data: expect.objectContaining({ answer: 'yes' }) })
    expect(events).toContainEqual({ event: 'apply_confirmation_answered', props: { postingId: 'p1', answer: 'yes', institutionId: 'i1', who: 'member' } })
    await syncMemberAnswer('c1', ['p1'], 'not_yet')
    expect(db.boardApplyAsk.findMany.mock.calls[1][0].where.OR).toEqual([{ answer: null }])
  })
})

describe('the subscriber’s answer page', () => {
  it('saves only with a valid signed link and a real answer', async () => {
    expect(await answerSubscriberAsk('bad.token.here', 'yes')).toMatchObject({ ok: false })
    const t = makeToken('board-ask', 'ask_123456')
    expect(await answerSubscriberAsk(t, 'maybe')).toMatchObject({ ok: false })
    db.boardApplyAsk.findUnique.mockResolvedValue({ id: 'ask_123456', postingId: 'p1', institutionId: 'i1', leadId: 'lead_1', answeredAt: null })
    expect(await answerSubscriberAsk(t, 'yes')).toEqual({ ok: true })
    expect(events.map((e) => e.event)).toContain('apply_confirmation_answered')
  })
})

describe('recording employer views', () => {
  const ctx = { mode: 'own', isNcAdmin: false, userId: 'emp-user', staffSeats: 0, employerProfileId: 'e1', institution: { id: 'i1', isDemo: false } }
  it('records one row per person and day, never the viewer themselves or sample people', async () => {
    db.employerProfile.findUnique.mockResolvedValue({ isSampleData: false, userId: 'emp-owner' })
    db.institutionMember.findMany.mockResolvedValue([
      { candidateId: 'c1', candidate: { userId: 'u1', isSampleData: false } },
      { candidateId: 'c2', candidate: { userId: 'emp-user', isSampleData: false } },
      { candidateId: 'c3', candidate: { userId: 'u3', isSampleData: true } },
    ])
    db.employerProfileView.createMany.mockResolvedValue({ count: 1 })
    await recordDossierViews(ctx, ['m1', 'm2', 'm3'], new Date('2027-03-10T15:00:00Z'))
    const arg = db.employerProfileView.createMany.mock.calls[0][0]
    expect(arg.skipDuplicates).toBe(true)
    expect(arg.data).toEqual([{ employerProfileId: 'e1', candidateId: 'c1', day: new Date('2027-03-10T00:00:00Z'), institutionId: 'i1' }])
    expect(events).toContainEqual({ event: 'profile_viewed_by_employer', props: { companyId: 'e1', institutionId: 'i1', people: 1 } })
  })
  it('records nothing for an admin, a demo, or a staff seat', async () => {
    db.employerProfile.findUnique.mockResolvedValue({ isSampleData: false, userId: 'emp-owner' })
    await recordDossierViews({ ...ctx, isNcAdmin: true }, ['m1'])
    await recordDossierViews({ ...ctx, institution: { id: 'i1', isDemo: true } }, ['m1'])
    await recordDossierViews({ ...ctx, staffSeats: 1 }, ['m1'])
    expect(db.employerProfileView.createMany).not.toHaveBeenCalled()
  })
})
