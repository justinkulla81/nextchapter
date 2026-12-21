import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  count: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  createMany: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
  instFind: vi.fn(),
  introUpdate: vi.fn(),
  transaction: vi.fn(),
  capture: vi.fn(),
  suggestions: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/higher-ed/access', () => ({
  requireWorkspace: async () => ({ institution: { id: 'org1', slug: 'one-lou', orgType: 'ECONOMIC_DEVELOPMENT' }, userId: 'u1', email: 'staff@example.com', readOnly: false }),
}))
vi.mock('@/lib/higher-ed/partner-audit', () => ({ recordInstitutionAudit: async () => {} }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: m.capture }))
vi.mock('@/lib/newcomers/store', () => ({
  NEWCOMERS_OFF_MESSAGE: 'switching on',
  isMissingTable: (e: { code?: string }) => e?.code === 'P2021',
  newcomerSuggestions: m.suggestions,
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    newcomerResource: { count: m.count, findFirst: m.findFirst, findMany: m.findMany, create: m.create, createMany: m.createMany, update: m.update, deleteMany: m.deleteMany },
    newcomerIntroRequest: { updateMany: m.introUpdate },
    institution: { findUnique: m.instFind },
    $transaction: m.transaction,
  },
}))

import {
  addNewcomerItemAction, addNewcomerSuggestionsAction, importNewcomerCsvAction, moveNewcomerItemAction, removeNewcomerItemAction, setNewcomerItemActiveAction, updateNewcomerItemAction,
} from './newcomer-actions'

beforeEach(() => {
  vi.clearAllMocks()
  m.count.mockResolvedValue(0)
  m.findFirst.mockResolvedValue({ position: 4 })
  m.create.mockResolvedValue({ id: 'n1' })
  m.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
})

describe('add', () => {
  it('refuses an invalid item without writing, and says what to fix', async () => {
    const r = await addNewcomerItemAction('one-lou', { kind: 'incentive', level: 'city', title: '' })
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/title/) })
    expect(m.create).not.toHaveBeenCalled()
  })
  it('adds at the end, unpublished by default, and fires newcomer_incentive_added', async () => {
    const r = await addNewcomerItemAction('one-lou', { kind: 'incentive', level: 'employer', title: 'JCPS relocation grant', amount: '$2,000-$4,000', url: 'https://teachkentucky.com/apply/' })
    expect(r.ok).toBe(true)
    expect(m.create.mock.calls[0][0].data).toMatchObject({ institutionId: 'org1', position: 5, active: false, title: 'JCPS relocation grant', createdBy: 'u1' })
    expect(m.capture).toHaveBeenCalledWith('u1', 'newcomer_incentive_added', expect.objectContaining({ orgId: 'org1', itemId: 'n1', active: false }))
    expect(m.capture).not.toHaveBeenCalledWith('u1', 'newcomer_incentive_published', expect.anything())
  })
  it('is fail-soft before the table exists', async () => {
    m.count.mockRejectedValue({ code: 'P2021' })
    expect(await addNewcomerItemAction('one-lou', { kind: 'incentive', level: 'city', title: 'x' })).toEqual({ ok: false, message: 'switching on' })
  })
  it('holds at most 200 items', async () => {
    m.count.mockResolvedValue(200)
    expect((await addNewcomerItemAction('one-lou', { kind: 'incentive', level: 'city', title: 'x' })).ok).toBe(false)
  })
})

describe('edit, publish, move, remove', () => {
  it('editing a suggestion clears "suggested" and records publishing', async () => {
    m.findFirst.mockResolvedValue({ active: false, suggested: true })
    const r = await updateNewcomerItemAction('one-lou', 'n1', { kind: 'incentive', level: 'city', title: 'Down payment help', active: true })
    expect(r.ok).toBe(true)
    expect(m.update.mock.calls[0][0]).toMatchObject({ where: { id: 'n1' }, data: { suggested: false, active: true } })
    expect(m.capture).toHaveBeenCalledWith('u1', 'newcomer_incentive_published', expect.objectContaining({ itemId: 'n1', published: true, suggested: true }))
  })
  it('does not touch another organization\'s item', async () => {
    m.findFirst.mockResolvedValue(null)
    expect((await setNewcomerItemActiveAction('one-lou', 'other', true)).ok).toBe(false)
    expect(m.findFirst.mock.calls[0][0].where).toEqual({ id: 'other', institutionId: 'org1' })
    expect(m.update).not.toHaveBeenCalled()
  })
  it('publishes and fires newcomer_incentive_published', async () => {
    m.findFirst.mockResolvedValue({ title: 'Live in Lou', suggested: true })
    await setNewcomerItemActiveAction('one-lou', 'n1', true)
    expect(m.update.mock.calls[0][0].data).toEqual({ active: true, suggested: false })
    expect(m.capture).toHaveBeenCalledWith('u1', 'newcomer_incentive_published', { orgId: 'org1', itemId: 'n1', published: true, suggested: true })
  })
  it('moves by swapping positions', async () => {
    m.findMany.mockResolvedValue([{ id: 'a', position: 0, title: 'a' }, { id: 'b', position: 1, title: 'b' }])
    m.transaction.mockResolvedValue([])
    await moveNewcomerItemAction('one-lou', 'b', 'up')
    expect(m.update.mock.calls.map((c) => c[0])).toEqual([{ where: { id: 'b' }, data: { position: 0 } }, { where: { id: 'a' }, data: { position: 1 } }])
  })
  it('removes only within the organization', async () => {
    m.deleteMany.mockResolvedValue({ count: 1 })
    expect((await removeNewcomerItemAction('one-lou', 'n1')).ok).toBe(true)
    expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: 'n1', institutionId: 'org1' } })
  })
})

describe('CSV import', () => {
  it('adds the good rows after the last item, reports the bad ones and fires newcomer_incentives_imported', async () => {
    const csv = 'level,title,amount,link,active\ncity,Down payment help,"Up to $25,000",https://example.org/dpa,yes\ncounty,,,,\nemployer,Relocation grant,,https://example.org/r,no\n'
    const r = await importNewcomerCsvAction('one-lou', csv)
    expect(r.ok).toBe(true)
    expect(r.errors).toEqual([{ row: 3, error: expect.stringMatching(/title/) }])
    const data = m.createMany.mock.calls[0][0].data
    expect(data).toHaveLength(2)
    expect(data[0]).toMatchObject({ title: 'Down payment help', amount: 'Up to $25,000', position: 5, active: true, institutionId: 'org1' })
    expect(data[1]).toMatchObject({ title: 'Relocation grant', position: 6, active: false })
    expect(m.capture).toHaveBeenCalledWith('u1', 'newcomer_incentives_imported', expect.objectContaining({ orgId: 'org1', added: 2, published: 1, errorRows: 1 }))
  })
  it('writes nothing when no row is good', async () => {
    const r = await importNewcomerCsvAction('one-lou', 'name\n\n')
    expect(r.ok).toBe(false)
    expect(m.createMany).not.toHaveBeenCalled()
  })
})

describe('suggestions', () => {
  it('are added unpublished and marked suggested', async () => {
    m.instFind.mockResolvedValue({ id: 'org1', profile: {}, enabledFeatures: {} })
    m.findMany.mockResolvedValue([{ source: null, position: 2 }])
    m.suggestions.mockResolvedValue([
      { source: 'relocate:louisville-ky', kind: 'link', level: 'other', title: 'Live in Lou', whoQualifies: null, amount: null, url: 'https://www.liveinlou.com/', verifiedOn: null, active: true },
    ])
    const r = await addNewcomerSuggestionsAction('one-lou')
    expect(r.ok).toBe(true)
    const call = m.createMany.mock.calls[0][0]
    expect(call.skipDuplicates).toBe(true)
    expect(call.data[0]).toMatchObject({ active: false, suggested: true, source: 'relocate:louisville-ky', position: 3, institutionId: 'org1' })
  })
})
