import { beforeEach, describe, expect, it, vi } from 'vitest'

// The builds that wrote placeholder hooks for the org feed now write to it (notifyOrg / the org-feed-sources writers): each
// item's kind, link inside the portal and dedupe key, and that a feed failure never reaches the caller.

const notifyOrg = vi.fn(async (..._a: unknown[]) => true)
const notifyAiBudget = vi.fn(async (..._a: unknown[]) => true)
const notifyRapidResponse = vi.fn(async (..._a: unknown[]) => true)
const listSetupTodos = vi.fn(async (..._a: unknown[]) => [] as unknown[])

vi.mock('@/lib/notifications/org-notifications', () => ({ notifyOrg: (...a: unknown[]) => notifyOrg(...a) }))
vi.mock('@/lib/notifications/org-feed-sources', () => ({
  notifyAiBudget: (...a: unknown[]) => notifyAiBudget(...a),
  notifyRapidResponse: (...a: unknown[]) => notifyRapidResponse(...a),
}))
vi.mock('@/lib/workforce/program-builder-data', () => ({ listSetupTodos: (...a: unknown[]) => listSetupTodos(...a) }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { postToOrgFeed, setOrgFeedSink } from '@/lib/ai-spend/org-feed-hook'
import { notifyRapidFeed, rapidFeedItem } from '@/lib/workforce/rapid-feed-hook'
import { moveFeedRow, notifyMoveEvent, portalPath } from '@/lib/workforce/move-notify'
import { inviteFinishedItem } from '@/lib/workforce/invite-setup'
import { setupTodoSummary } from '@/lib/notifications/setup-todos-hook'
import { newcomerIntroItem, notifyOrgOfIntro } from '@/lib/newcomers/store'
import { relocatorFeedItem } from '@/lib/workforce/relocators-core'
import { deliverIndustryLayoffNotification } from '@/lib/workforce/industries-data'
import { ORG_NOTIFICATION_KINDS, KIND_LABELS, matchesFilter } from '@/lib/notifications/org-feed-kinds'

const isPortalPath = (h: string) => h.startsWith('/') && !h.startsWith('//') && !h.startsWith('/i/')

beforeEach(() => {
  for (const f of [notifyOrg, notifyAiBudget, notifyRapidResponse, listSetupTodos]) f.mockClear()
  setOrgFeedSink(null)
})

describe('AI budget notices', () => {
  it('load the feed writer lazily on any instance, with no registration', async () => {
    await postToOrgFeed('inst1', { kind: 'ai_budget_100', title: 'Budget used', body: 'Paused until the 1st.', priority: 'action', href: '/admin/ai-budget', data: { period: '2026-12' } })
    expect(notifyAiBudget).toHaveBeenCalledWith('inst1', { kind: 'ai_budget_100', title: 'Budget used', body: 'Paused until the 1st.', priority: 'action', data: { period: '2026-12' } })
  })
  it('never throw into the budget code', async () => {
    notifyAiBudget.mockRejectedValueOnce(new Error('db down'))
    await expect(postToOrgFeed('inst1', { kind: 'ai_budget_80', title: 't', body: 'b', priority: 'info', href: '/x' })).resolves.toBeUndefined()
  })
})

describe('rapid response milestones', () => {
  const first = { kind: 'rapid_first_signup' as const, institutionId: 'inst1', rapidResponseId: 'rr1', employer: 'Northwind', count: 1 as const }
  it('write one item per offer and milestone, opening the offer', async () => {
    await notifyRapidFeed(first)
    expect(notifyRapidResponse).toHaveBeenCalledWith('inst1', expect.objectContaining({ responseId: 'rr1', step: 'first_signup', title: 'The first person from the Northwind layoff joined.', href: '/hub/layoffs?response=rr1' }))
    expect(rapidFeedItem({ ...first, kind: 'rapid_onboarded_milestone', count: 25 }).step).toBe('onboarded_25')
  })
  it('never stop a sign-up', async () => {
    notifyRapidResponse.mockRejectedValueOnce(new Error('db down'))
    await expect(notifyRapidFeed(first)).resolves.toBeUndefined()
  })
})

describe('move verification', () => {
  it('posts with a portal path, the first move once per organization and each employer answer once per check-in', async () => {
    expect(portalPath('/i/one-louisville/workforce-hub/board?r=movers')).toBe('/workforce-hub/board?r=movers')
    await notifyMoveEvent('inst1', { kind: 'first_confirmed_move', checkInId: 'c1', county: 'Jefferson County' }, '/i/one-louisville/workforce-hub/board?r=movers')
    expect(notifyOrg).toHaveBeenLastCalledWith('inst1', expect.objectContaining({ kind: 'move_first_confirmed', href: '/workforce-hub/board?r=movers', dedupeKey: 'move_first_confirmed', priority: 'normal' }))
    await notifyMoveEvent('inst1', { kind: 'employer_confirmed', checkInId: 'c2', company: 'Example Health', answer: 'NO' }, '/i/one-louisville/workforce-hub/board?r=movers')
    expect(notifyOrg).toHaveBeenLastCalledWith('inst1', expect.objectContaining({ kind: 'move_employer_answered', dedupeKey: 'move_employer_answered:c2', priority: 'action' }))
  })
  it('never names a person', () => {
    const row = moveFeedRow({ kind: 'move_employer_answered', title: 'Employer answered', body: 'Example Health confirmed a hire.', priority: 'info', href: '/i/x/y', data: { checkInId: 'c3' } })
    expect(JSON.stringify(row)).not.toMatch(/name/i)
  })
  it('never throws', async () => {
    notifyOrg.mockRejectedValueOnce(new Error('db down'))
    await expect(notifyMoveEvent('inst1', { kind: 'first_confirmed_move', checkInId: 'c1', county: null }, '/i/x/y')).resolves.toBeUndefined()
  })
})

describe('invite setup finished', () => {
  it('is one item per invite setup, linking where the inviter works with them', () => {
    const p = inviteFinishedItem('partner', 'Sample County', 'partner:p1')
    expect(p).toMatchObject({ kind: 'invite_setup_finished', title: 'Sample County finished setup', href: '/partner-hub/partners', dedupeKey: 'invite_setup_finished:partner:p1' })
    expect(inviteFinishedItem('employer', 'Example Health', 'company:c1').href).toBe('/hub/companies')
    expect(isPortalPath(inviteFinishedItem('staff', 'a@example.com', 'user:u1').href)).toBe(true)
  })
})

describe('the setup line', () => {
  it('counts the program builder’s open to-dos and links to Admin', async () => {
    listSetupTodos.mockResolvedValueOnce([{ key: 'a' }, { key: 'b' }])
    expect(await setupTodoSummary('inst1')).toEqual({ count: 2, href: '/admin' })
    listSetupTodos.mockResolvedValueOnce([])
    expect(await setupTodoSummary('inst1')).toBeNull()
  })
})

describe('newcomer intro requests', () => {
  it('post one item per request to Talent Hub › Newcomer welcome', async () => {
    await notifyOrgOfIntro({ institutionId: 'inst1', requestId: 'r1', name: 'Sample Person', fromName: 'Dallas, TX' })
    expect(notifyOrg).toHaveBeenCalledWith('inst1', expect.objectContaining({ kind: 'newcomer_intro', href: '/hub/newcomers#intro-requests', dedupeKey: 'newcomer_intro:r1' }))
    expect(newcomerIntroItem({ institutionId: 'i', requestId: 'r', name: ' ', fromName: null }).title).toBe('Someone asked to talk to you')
    const app = newcomerIntroItem({ institutionId: 'i', requestId: 'r3', name: 'Sample Person', fromName: 'Dallas, TX', kind: 'application', resourceTitle: 'Live in Lou bonus', track: 'remote' })
    expect(app).toMatchObject({ title: 'Sample Person applied for Live in Lou bonus through you', body: 'Moving from Dallas, TX, keeping their remote job. They applied from your newcomer welcome page.', dedupeKey: 'newcomer_application:r3' })
  })
  it('never throw into the request', async () => {
    notifyOrg.mockRejectedValueOnce(new Error('db down'))
    await expect(notifyOrgOfIntro({ institutionId: 'inst1', requestId: 'r2', name: 'A', fromName: null })).resolves.toBeUndefined()
  })
})

describe('relocator handoffs', () => {
  it('say who flagged them and describe the person without their name', () => {
    const item = relocatorFeedItem({ id: 'h1', sourceName: 'KentuckianaWorks', field: 'Finance manager', movingFrom: 'Dallas', timing: null })
    expect(item).toEqual({ requestId: 'h1', title: 'KentuckianaWorks flagged someone moving to the region', body: 'A finance manager moving from Dallas. Match them to open jobs or introduce them to an employer.', href: '/hub/relocators#relocator-h1' })
  })
})

describe('industry layoffs', () => {
  it('deliver the to-do as an action item under the portal, once per organization and layoff', async () => {
    const ok = await deliverIndustryLayoffNotification({ institutionId: 'inst1', kind: 'industry_layoff', priority: 'action', title: 'Example Co cut 400 in Columbus', body: 'Your kit is ready.', path: '/hub/industries?event=e1', dedupeKey: 'industry_layoff:e1' })
    expect(ok).toBe(true)
    expect(notifyOrg).toHaveBeenCalledWith('inst1', { kind: 'industry_layoff', title: 'Example Co cut 400 in Columbus', body: 'Your kit is ready.', href: '/hub/industries?event=e1', dedupeKey: 'industry_layoff:e1', priority: 'action' })
    notifyOrg.mockRejectedValueOnce(new Error('db down'))
    expect(await deliverIndustryLayoffNotification({ institutionId: 'inst1', kind: 'industry_layoff', priority: 'action', title: 't', body: 'b', path: '/x', dedupeKey: 'k' })).toBe(false)
  })
})

describe('kinds', () => {
  it('give every new kind a label and a filter', () => {
    for (const k of ['industry_layoff', 'newcomer_intro', 'invite_setup_finished', 'move_first_confirmed', 'move_employer_answered', 'relocation_network'] as const) {
      expect(ORG_NOTIFICATION_KINDS).toContain(k)
      expect(KIND_LABELS[k]).toBeTruthy()
      expect(['layoffs', 'people'].some((f) => matchesFilter({ kind: k, priority: 'normal' }, f as 'layoffs' | 'people'))).toBe(true)
    }
    expect(matchesFilter({ kind: 'industry_layoff', priority: 'action' }, 'action')).toBe(true)
  })
})
