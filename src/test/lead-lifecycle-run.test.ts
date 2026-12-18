import { beforeEach, describe, expect, it, vi } from 'vitest'

const H = 60 * 60 * 1000
const now = new Date('2026-10-28T12:00:00Z')
const ago = (hours: number) => new Date(now.getTime() - hours * H)

const db = {
  homepageLead: [] as Record<string, unknown>[],
  newsletter: [] as Record<string, unknown>[],
  waitlist: [] as Record<string, unknown>[],
  persons: [] as Record<string, unknown>[],
  suppressed: [] as Record<string, unknown>[],
  members: [] as Record<string, unknown>[],
  unsubscribedHome: [] as Record<string, unknown>[],
  sent: [] as Record<string, unknown>[],
  profiles: [] as Record<string, unknown>[],
  companies: [] as Record<string, unknown>[],
}
const sendLifecycleEmail = vi.fn()
const fileLeadInCrm = vi.fn()

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    homepageLead: {
      findMany: async ({ where }: { where: { kind?: string; unsubscribedAt?: unknown } }) =>
        where.kind ? db.homepageLead.filter((l) => l.kind === where.kind) : db.unsubscribedHome,
    },
    newsletterSubscriber: { findMany: async ({ where }: { where: { unsubscribedAt?: unknown } }) => (where.unsubscribedAt === null ? db.newsletter : []) },
    waitlistSignup: { findMany: async () => db.waitlist },
    crmPerson: { findMany: async () => db.persons },
    mailingSuppression: { findMany: async () => db.suppressed },
    mailingListMember: { findMany: async () => db.members },
    crmActivity: { findMany: async () => db.sent },
    candidateProfile: { findMany: async () => db.profiles },
    company: { findMany: async () => db.companies },
  },
}))
vi.mock('@/lib/jobs/public-job-page-server', () => ({ publicJobLabels: async () => new Map() }))
vi.mock('@/lib/leads/lifecycle/file-lead', () => ({ fileLeadInCrm: (...a: unknown[]) => fileLeadInCrm(...a), isInternalAddress: (e: string) => e.endsWith('@launchyournextchapter.com') }))
vi.mock('@/lib/leads/lifecycle/send', () => ({ lifecycleRef: (s: string, e: string) => `lifecycle:${s}:${e}`, sendLifecycleEmail: (...a: unknown[]) => sendLifecycleEmail(...a) }))

import { runLeadLifecycle } from '@/lib/leads/lifecycle/run'

describe('runLeadLifecycle', () => {
  beforeEach(() => {
    for (const k of Object.keys(db) as (keyof typeof db)[]) db[k] = []
    sendLifecycleEmail.mockReset().mockResolvedValue(true)
    fileLeadInCrm.mockReset().mockResolvedValue('person_1')
    process.env.LEAD_LIFECYCLE_EMAILS = '1'
  })

  it('welcomes a company-interest lead by the company\'s own name, and skips a member whose CRM person is not linked', async () => {
    db.homepageLead = [
      { kind: 'company_interest', email: 'fan@example.org', searchQ: 'burke+co', createdAt: ago(5) },
      { kind: 'company_interest', email: 'member@example.org', searchQ: 'amazon', createdAt: ago(5) },
    ]
    db.companies = [{ name: 'Burke+co', canonicalNameNormalized: 'burke' }]
    db.profiles = [{ email: 'Member@Example.org' }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail.mock.calls.map(([c]) => c)).toEqual([
      expect.objectContaining({ email: 'fan@example.org', variant: 'company_interest', step: 'welcome', context: expect.objectContaining({ detail: 'Burke+co' }) }),
    ])
  })

  it('welcomes a recruiter-interest lead with the field they asked about, and skips one who has since registered', async () => {
    db.homepageLead = [
      { kind: 'recruiter_interest', email: 'Seeker@Example.org', searchQ: 'sales', createdAt: ago(24 * 7) },
      { kind: 'recruiter_interest', email: 'member@example.org', searchQ: 'finance', createdAt: ago(2) },
    ]
    db.persons = [{ id: 'person_member', email: 'member@example.org', candidateId: 'cand_1' }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail.mock.calls.map(([c]) => c)).toEqual([
      expect.objectContaining({ email: 'seeker@example.org', variant: 'recruiter_interest', step: 'welcome', context: expect.objectContaining({ detail: 'sales' }) }),
    ])
  })

  it('welcomes a confirmed job alert and acknowledges a business waitlist signup, leaving members who may still be mid-signup alone for a day', async () => {
    db.homepageLead = [{ kind: 'job_alert', email: 'Alert@Example.org', searchQ: 'product manager', searchLoc: 'Denver', confirmedAt: ago(1) }]
    db.waitlist = [
      { audience: 'Employer', payload: { email: 'hr@acme.example' }, createdAt: ago(2) },
      { audience: 'onboarding_no_gmail', payload: { email: 'member@example.org' }, createdAt: ago(2) },
      { audience: 'friend_referral', payload: { friendEmail: 'friend@example.org' }, createdAt: ago(2) },
    ]
    const summary = await runLeadLifecycle(now)
    const calls = sendLifecycleEmail.mock.calls.map(([c]) => ({ email: c.email, variant: c.variant, step: c.step }))
    expect(calls).toEqual(
      expect.arrayContaining([
        { email: 'alert@example.org', variant: 'job_alert', step: 'welcome' },
        { email: 'hr@acme.example', variant: 'waitlist_b2b', step: 'welcome' },
      ]),
    )
    expect(calls).toHaveLength(2)
    expect(summary.steps.welcome).toBe(2)
  })

  it('files only leads not filed yet: one already in the CRM and on the leads list is skipped, and still gets its email', async () => {
    db.homepageLead = [
      { kind: 'job_alert', email: 'filed@example.org', searchQ: 'analyst', searchLoc: 'Austin', confirmedAt: ago(1) },
      { kind: 'job_alert', email: 'new@example.org', searchQ: 'analyst', searchLoc: 'Austin', confirmedAt: ago(1) },
    ]
    db.persons = [{ id: 'person_filed', email: 'filed@example.org', candidateId: null }]
    db.members = [{ email: 'filed@example.org', status: 'ACTIVE' }]
    await runLeadLifecycle(now)
    expect(fileLeadInCrm.mock.calls.map(([l]) => l.email)).toEqual(['new@example.org'])
    expect(sendLifecycleEmail.mock.calls.find(([c]) => c.email === 'filed@example.org')?.[0].personId).toBe('person_filed')
  })

  it('welcomes a member who stopped at the no-Gmail step once a day has passed, with a note that Gmail is not needed', async () => {
    db.waitlist = [{ audience: 'onboarding_no_gmail', payload: { email: 'member@example.org' }, createdAt: ago(24 * 3) }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail.mock.calls[0][0]).toMatchObject({ email: 'member@example.org', variant: 'waitlist', step: 'welcome', context: { detail: 'onboarding_no_gmail' } })
  })

  it('sends nothing to someone registered, unsubscribed, on the stop list or off the website-leads list', async () => {
    db.newsletter = ['reg', 'unsub', 'stop', 'off'].map((n) => ({ email: `${n}@example.org`, createdAt: ago(1) }))
    db.persons = [{ id: 'p1', email: 'reg@example.org', candidateId: 'cand_1' }]
    db.unsubscribedHome = [{ email: 'unsub@example.org' }]
    db.suppressed = [{ email: 'stop@example.org' }]
    db.members = [{ email: 'off@example.org', status: 'UNSUBSCRIBED' }]
    const summary = await runLeadLifecycle(now)
    expect(sendLifecycleEmail).not.toHaveBeenCalled()
    expect(summary.registered).toBe(1)
    expect(summary.stopped).toBe(3)
  })

  it('is a dry run unless the switch is on: counts what it would send, sends nothing', async () => {
    delete process.env.LEAD_LIFECYCLE_EMAILS
    db.newsletter = [{ email: 'new@example.org', createdAt: ago(1) }]
    const summary = await runLeadLifecycle(now)
    expect(summary.mode).toBe('dry-run')
    expect(summary.steps.welcome).toBe(1)
    expect(sendLifecycleEmail).not.toHaveBeenCalled()
  })

  it('catches up a signup from last week that never got a welcome', async () => {
    db.newsletter = [{ email: 'old@example.org', createdAt: ago(24 * 7) }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail.mock.calls[0][0]).toMatchObject({ step: 'welcome', variant: 'newsletter' })
  })

  it('does not mail the back catalogue: a signup from three weeks ago gets no welcome', async () => {
    db.newsletter = [{ email: 'old@example.org', createdAt: ago(24 * 21) }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail).not.toHaveBeenCalled()
  })

  it('sends the first reminder once the welcome is old enough, and never the same step twice', async () => {
    db.newsletter = [{ email: 'old@example.org', createdAt: ago(24 * 8) }]
    db.sent = [{ sourceRef: 'lifecycle:welcome:old@example.org', occurredAt: ago(24 * 8) }]
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail.mock.calls[0][0]).toMatchObject({ step: 'nudge1', variant: 'newsletter' })

    sendLifecycleEmail.mockClear()
    db.sent.push({ sourceRef: 'lifecycle:nudge1:old@example.org', occurredAt: ago(24) })
    await runLeadLifecycle(now)
    expect(sendLifecycleEmail).not.toHaveBeenCalled()
  })
})
