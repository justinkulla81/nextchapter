import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  crmOrganization: { upsert: vi.fn() },
  crmPerson: { findUniqueOrThrow: vi.fn(), update: vi.fn(), create: vi.fn() },
  crmActivity: { create: vi.fn() },
  searchFirm: { findFirst: vi.fn() },
  searchRequest: { create: vi.fn() },
}))
const addContactToCrm = vi.hoisted(() => vi.fn())
const findEmailOwner = vi.hoisted(() => vi.fn())
const notifyNewLead = vi.hoisted(() => vi.fn())
const captureServerEvent = vi.hoisted(() => vi.fn())

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({
  after: () => {
    throw new Error('outside a request')
  },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/crm/add-contact', () => ({ addContactToCrm }))
vi.mock('@/lib/crm/email-owner', () => ({ findEmailOwner }))
vi.mock('@/lib/leads/notify-new-lead', () => ({ notifyNewLead }))
vi.mock('@/lib/leads/lifecycle/file-lead', () => ({ isInternalAddress: (e: string) => e.endsWith('@launchyournextchapter.com') }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent }))

import { fileB2bSignupLead, isTestAddress, nameFromEmail, type B2bSignupLead } from '@/lib/crm/b2b-signup-lead'
import { submitSearch } from '@/app/submit-search/actions'

const base: B2bSignupLead = {
  source: 'talent_signup', ref: 'emp_1', email: 'Dana@Acme.co', fullName: 'Dana Reyes', orgName: 'Acme Corp', orgType: 'EMPLOYER',
  roles: ['HIRING_MANAGER'], channel: 'Employer signup', summary: 'Signed up as an employer (Acme Corp)', note: 'Company: Acme Corp',
}

describe('fileB2bSignupLead', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.crmOrganization.upsert.mockResolvedValue({ id: 'org_1', name: 'Acme Corp' })
    db.crmPerson.update.mockResolvedValue({})
    db.crmPerson.create.mockResolvedValue({ id: 'p_new' })
    db.crmActivity.create.mockResolvedValue({})
    addContactToCrm.mockResolvedValue({ outcome: 'added', personId: 'p_1' })
    findEmailOwner.mockResolvedValue(null)
  })

  it('files the person at their organization with a follow-up due now, alerts the owner and fires b2b_lead_filed', async () => {
    const r = await fileB2bSignupLead(base)
    expect(r).toEqual({ personId: 'p_1', orgId: 'org_1' })
    expect(db.crmOrganization.upsert.mock.calls[0][0]).toMatchObject({ create: { name: 'Acme Corp', orgTypes: ['EMPLOYER'] }, update: {} })
    expect(addContactToCrm.mock.calls[0][0]).toMatchObject({ email: 'dana@acme.co', orgId: 'org_1', roles: ['HIRING_MANAGER'], goals: ['BD'], priority: 'P0' })
    const upd = db.crmPerson.update.mock.calls[0][0]
    expect(upd.where).toEqual({ id: 'p_1' })
    expect(upd.data.nextFollowUpNote).toBe('Signed up as an employer (Acme Corp). Reply today.')
    expect(Math.abs(upd.data.nextFollowUpAt.getTime() - Date.now())).toBeLessThan(5000)
    expect(upd.data.emailSource).toBe('website_signup')
    expect(db.crmActivity.create.mock.calls[0][0].data).toMatchObject({ type: 'NOTE', direction: 'INBOUND', personId: 'p_1', sourceRef: 'b2b:talent_signup:emp_1' })
    expect(captureServerEvent).toHaveBeenCalledWith('dana@acme.co', 'b2b_lead_filed', expect.objectContaining({ source: 'talent_signup', personId: 'p_1', orgId: 'org_1' }))
    expect(notifyNewLead).toHaveBeenCalledWith(expect.objectContaining({ email: 'dana@acme.co', channel: 'Employer signup', filedPersonId: 'p_1' }))
  })

  it('without a real organization, files the person alone and flags them to complete', async () => {
    const r = await fileB2bSignupLead({ ...base, source: 'recruiter_signup', orgName: null, orgType: 'SEARCH_FIRM', roles: ['RECRUITER_PROSPECT'] })
    expect(r).toEqual({ personId: 'p_new', orgId: null })
    expect(addContactToCrm).not.toHaveBeenCalled()
    expect(db.crmPerson.create.mock.calls[0][0].data).toMatchObject({ fullName: 'Dana Reyes', email: 'dana@acme.co', roles: ['RECRUITER_PROSPECT'], needsCompletion: true })
  })

  it('adds roles to a person already in the CRM and keeps their priority', async () => {
    findEmailOwner.mockResolvedValue({ id: 'p_old', fullName: 'Dana Reyes', deleted: false })
    db.crmPerson.findUniqueOrThrow.mockResolvedValue({ roles: ['JOB_SEEKER'], goals: [], priority: 'P2' })
    const r = await fileB2bSignupLead({ ...base, orgName: '' })
    expect(r?.personId).toBe('p_old')
    expect(db.crmPerson.update.mock.calls[0][0].data).toEqual({ roles: ['JOB_SEEKER', 'HIRING_MANAGER'], goals: ['BD'] })
    expect(db.crmPerson.update.mock.calls[1][0].data.emailSource).toBeUndefined()
  })

  it('never stores a shared mailbox on the person', async () => {
    await fileB2bSignupLead({ ...base, email: 'careers@acme.co' })
    expect(addContactToCrm.mock.calls[0][0].email).toBeNull()
  })

  it('skips test and internal addresses and a person who was removed', async () => {
    expect(await fileB2bSignupLead({ ...base, email: 'nctest1@example.com' })).toBeNull()
    expect(await fileB2bSignupLead({ ...base, email: 'me@launchyournextchapter.com' })).toBeNull()
    addContactToCrm.mockResolvedValueOnce({ outcome: 'removed' })
    expect(await fileB2bSignupLead(base)).toBeNull()
    expect(notifyNewLead).not.toHaveBeenCalled()
    expect(captureServerEvent).not.toHaveBeenCalled()
  })

  it('never throws on a CRM error, and still alerts the owner', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    addContactToCrm.mockRejectedValueOnce(new Error('db down'))
    await expect(fileB2bSignupLead(base)).resolves.toBeNull()
    expect(notifyNewLead).toHaveBeenCalledWith(expect.objectContaining({ filedPersonId: null }))
    spy.mockRestore()
  })

  it('names a person from their address when the form asks for no name', async () => {
    expect(nameFromEmail('jane.doe@acme.org')).toBe('Jane Doe')
    await fileB2bSignupLead({ ...base, fullName: null, source: 'workforce_demo' })
    expect(addContactToCrm.mock.calls[0][0].fullName).toBe('Dana')
    expect(db.crmPerson.update.mock.calls[0][0].data.needsCompletion).toBe(true)
  })

  it('knows the reserved test domains', () => {
    for (const e of ['a@example.com', 'a@example.org', 'a@mail.example.net', 'a@x.test']) expect(isTestAddress(e)).toBe(true)
    expect(isTestAddress('a@examples.com')).toBe(false)
  })
})

describe('submitSearch files the search firm contact', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.crmOrganization.upsert.mockResolvedValue({ id: 'org_k', name: 'Keller Search' })
    db.crmPerson.update.mockResolvedValue({})
    db.crmActivity.create.mockResolvedValue({})
    addContactToCrm.mockResolvedValue({ outcome: 'added', personId: 'p_k' })
    db.searchFirm.findFirst.mockResolvedValue(null)
    db.searchRequest.create.mockResolvedValue({ id: 'sr_1' })
  })

  it('saves the search and files the person, without waiting on the CRM', async () => {
    const f = new FormData()
    for (const [k, v] of Object.entries({ firmName: 'Keller Search', contactName: 'Pat Keller', contactEmail: 'pat@kellersearch.com', roleTitle: 'VP Finance', level: 'Vice President' })) f.set(k, v)
    expect(await submitSearch(undefined, f)).toEqual({ sent: true })
    await new Promise((r) => setTimeout(r, 0))
    expect(addContactToCrm.mock.calls[0][0]).toMatchObject({ fullName: 'Pat Keller', email: 'pat@kellersearch.com', orgId: 'org_k', roles: ['RECRUITER_PROSPECT'] })
    expect(db.crmPerson.update.mock.calls[0][0].data.nextFollowUpNote).toBe('Sent a search: VP Finance. Reply today.')
    expect(db.crmActivity.create.mock.calls[0][0].data.sourceRef).toBe('b2b:search_request:sr_1')
    expect(captureServerEvent).toHaveBeenCalledWith('pat@kellersearch.com', 'b2b_lead_filed', expect.objectContaining({ source: 'search_request', personId: 'p_k', orgId: 'org_k' }))
  })
})
