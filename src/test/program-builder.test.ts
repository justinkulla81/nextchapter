import { describe, expect, it } from 'vitest'
import {
  activeModules, buildSetupTodos, campaignHref, demoProgram, newlyActive, progressLine, readDismissed, readDrafts, readMarkets, readProgram,
  readRules, splitTodos, DEFAULT_RULES, EMPTY_STATE, MODULES, type TodoInput,
} from '@/lib/workforce/program-builder'
import {
  inviteFinished, inviteSteps, inviteTodos, inviteWho, nextInviteStep, readInviteSetup, readNotifyChoice, EMPTY_INVITE_STATE, type InviteFacts,
} from '@/lib/workforce/invite-setup'

const step = (key: string, done: boolean) => ({ key, done, title: key, why: `why ${key}` }) as unknown as TodoInput['steps'][number]

const base = (over: Partial<TodoInput> = {}): TodoInput => ({
  steps: [step('org', true), step('people', false), step('region', true), step('markets', true), step('campaign', false), step('rules', false), step('partners', false)],
  state: structuredClone(EMPTY_STATE),
  drafts: {},
  markets: [],
  marketNames: {},
  campaignLinks: {},
  orgName: 'One Test',
  homeCity: 'Louisville',
  publicUrl: 'https://launchyournextchapter.com/i/one-test',
  setupHref: '/i/one-test/admin',
  hasLogo: true,
  memberCompanies: 0,
  ...over,
})

describe('program builder: stored state is fail-soft', () => {
  it('reads nothing as empty', () => {
    expect(readProgram(null)).toEqual(EMPTY_STATE)
    expect(readProgram({ programBuilder: 'junk' })).toEqual(EMPTY_STATE)
    expect(readDrafts({ setupDrafts: { staff: { text: 1 } } })).toEqual({})
    expect(readDismissed({ setupDismissed: ['a', 'a', 3, 'b'] })).toEqual(['a', 'b'])
    expect(readRules({ whoPosts: 'nobody' })).toEqual(DEFAULT_RULES)
  })
  it('keeps a campaign link key and drops a bad one', () => {
    const at = new Date().toISOString()
    const s = readProgram({ programBuilder: { campaigns: [{ id: 'pb-1', cbsa: '19100', headline: 'Hi', createdAt: at, link: 'dallas-campaign' }, { id: 'pb-2', cbsa: '19100', headline: 'Hi', createdAt: at, link: 'BAD KEY' }] } })
    expect(s.campaigns[0].link).toBe('dallas-campaign')
    expect(s.campaigns[1].link).toBeUndefined()
  })
  it('reads markets as strings or objects, tracks filtered, capped at eight', () => {
    const m = readMarkets({ trackedMarkets: ['19100', { cbsa: '34980' }, ...Array.from({ length: 10 }, (_, i) => String(10000 + i))], marketTracks: { '19100': ['jobs', 'nope'] } })
    expect(m).toHaveLength(8)
    expect(m[0]).toEqual({ cbsa: '19100', tracks: ['jobs'] })
  })
})

describe('program builder: modules light up from steps', () => {
  it('region switches on hiring, layoffs and the region modules', () => {
    const on = activeModules([{ key: 'region', done: true } as never])
    expect(on).toContain('hiring')
    expect(on).toContain('layoffs')
    expect(on).not.toContain('markets')
  })
  it('newlyActive names only what a step added', () => {
    expect(newlyActive([{ key: 'region', done: true } as never], [{ key: 'region', done: true } as never, { key: 'markets', done: true } as never])).toEqual(['markets'])
  })
  it('progress counts the parts that are on', () => {
    expect(progressLine([]).line).toBe(`0 of ${MODULES.length} parts of your program are on`)
  })
})

describe('program builder: the standing to-do list', () => {
  it('lists each step not done, and a send list', () => {
    const t = buildSetupTodos(base({ drafts: { staff: { text: 'a@example.com', option: 'colleague_full', rows: 3, at: '2026-12-21T00:00:00.000Z' } } }))
    expect(t.map((x) => x.key)).toEqual(expect.arrayContaining(['step:people', 'step:campaign', 'step:rules', 'step:partners', 'send_staff:2026-12-21T00:00:00.000Z']))
    expect(t.find((x) => x.kind === 'send_staff')?.title).toBe('Send 3 team invites')
  })
  it('asks for a logo and a track only when they are missing', () => {
    const t = buildSetupTodos(base({ hasLogo: false, markets: [{ cbsa: '19100', tracks: [] }], marketNames: { '19100': 'Dallas' } }))
    expect(t.some((x) => x.key === 'add_logo')).toBe(true)
    expect(t.find((x) => x.key === 'market_tracks:19100')?.title).toBe('Switch on a track for Dallas')
    expect(buildSetupTodos(base()).some((x) => x.key === 'add_logo')).toBe(false)
  })
  it('the short partner version keeps only its steps', () => {
    const t = buildSetupTodos(base({ only: ['org', 'people', 'region', 'rules'] }))
    expect(t.some((x) => x.key === 'step:partners')).toBe(false)
    expect(t.some((x) => x.key === 'step:people')).toBe(true)
  })
  it('dismissed items move aside and done items leave', () => {
    const all = buildSetupTodos(base())
    const state = { todos: { 'step:rules': { state: 'done' as const, at: '2026-12-21T00:00:00.000Z' } } }
    const { open, dismissed } = splitTodos(all, ['step:people'], state)
    expect(dismissed.map((x) => x.key)).toEqual(['step:people'])
    expect(open.some((x) => x.key === 'step:rules')).toBe(false)
  })
  it('drafts are mailto links she sends herself', () => {
    const s = structuredClone(EMPTY_STATE)
    s.region.flaggedEmployers = ['Acme Example Co']
    const t = buildSetupTodos(base({ state: s }))
    const ask = t.find((x) => x.kind === 'ask_employer')
    expect(ask?.action.href?.startsWith('mailto:')).toBe(true)
    expect(ask?.doneOnClick).toBe(true)
  })
})

describe('program builder: campaign links and the demo', () => {
  it('builds a tracked link for any metro when the page takes any', () => {
    const href = campaignHref({ page: 'https://launchyournextchapter.com/demo/louisville-talent', markets: null }, 'one-test', { id: 'pb-abc', cbsa: '19100' })
    expect(href).toContain('utm_campaign=pb-abc')
    expect(href).toContain('market=19100')
    expect(href).toContain('pb=one-test')
    expect(campaignHref({ page: null, markets: {} }, 'one-test', { id: 'pb-abc', cbsa: '19100' })).toBeNull()
  })
  it('the demo program is prefilled and started', () => {
    const d = demoProgram(new Date('2026-12-21T12:00:00Z'), { counties: ['21111'], markets: ['19100'] })
    expect(d.state.startedAt).toBeTruthy()
    expect(d.markets[0].cbsa).toBe('19100')
    for (const draft of Object.values(d.drafts)) expect(draft?.text).not.toMatch(/@(?!example\.)/)
  })
})

const facts = (over: Partial<InviteFacts> = {}): InviteFacts => ({
  mfaRequired: false, mfaVerified: false, regionNotices: 4, rapidStarted: 0, partnerNamed: false, partnerColleagues: 0, partnerCommitments: 0,
  companyProfile: false, companyJobs: 0, openToRelocators: false, pledgeAvailable: false, companyColleagues: 0, ...over,
})

describe('invite setup: a short setup per kind of invite', () => {
  it('every kind has two to four steps', () => {
    for (const kind of ['staff', 'rapid_response', 'partner', 'employer'] as const) {
      const n = inviteSteps(kind, facts({ mfaRequired: true }), EMPTY_INVITE_STATE).length
      expect(n).toBeGreaterThanOrEqual(2)
      expect(n).toBeLessThanOrEqual(4)
    }
  })
  it('shows two-step sign-in only where the organization requires it', () => {
    expect(inviteSteps('staff', facts(), EMPTY_INVITE_STATE).map((s) => s.key)).toEqual(['role', 'notify'])
    expect(inviteSteps('staff', facts({ mfaRequired: true }), EMPTY_INVITE_STATE).map((s) => s.key)).toEqual(['role', 'notify', 'two_step'])
  })
  it('done comes from the facts; skipped steps stay as to-dos', () => {
    const state = readInviteSetup({ inviteSetup: { 'partner:p1': { kind: 'partner', steps: { org: { status: 'done', at: '2026-12-21T00:00:00.000Z' }, area: { status: 'skipped', at: '2026-12-21T00:00:00.000Z' } } } } }, 'partner:p1')
    const steps = inviteSteps('partner', facts({ partnerCommitments: 2 }), state)
    expect(steps.find((s) => s.key === 'org')?.done).toBe(true)
    expect(steps.find((s) => s.key === 'share')?.done).toBe(true)
    expect(steps.find((s) => s.key === 'area')?.skipped).toBe(true)
    expect(nextInviteStep(steps)?.key).toBe('people')
    expect(inviteFinished(steps, state)).toBe(false)
    const todos = inviteTodos('partner', steps, { home: '/i/x/partnerview', partner: '/i/x/partnerview/shared' })
    expect(todos.map((t) => t.key)).toEqual(['step:area', 'step:people', 'shared'])
    expect(todos[0].cta).toBe('Do it now')
  })
  it('keeps setups apart by who they are for', () => {
    expect(inviteWho('staff', { userId: 'u1' })).toBe('user:u1')
    expect(inviteWho('partner', { partnerId: 'p1' })).toBe('partner:p1')
    expect(inviteWho('employer', { companyId: null })).toBeNull()
  })
  it('reads a notification choice, and nothing malformed', () => {
    expect(readNotifyChoice({ inviteSetup: { 'user:u1': { notify: 'weekly' } } }, 'u1')).toBe('weekly')
    expect(readNotifyChoice({ inviteSetup: { 'user:u1': { notify: 'loud' } } }, 'u1')).toBeNull()
    expect(readInviteSetup({ inviteSetup: 'junk' }, 'user:u1')).toEqual(EMPTY_INVITE_STATE)
  })
})
