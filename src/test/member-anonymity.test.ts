import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ institutionMember: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn() }, institution: { findUnique: vi.fn() } }))
vi.mock('server-only', () => ({}))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))

import { anonymousNote, nameChoiceFields, offersNameChoice, selfJoinFields, staffName } from '@/lib/workforce/member-anonymity'
import { visibleMemberIds, visibleMemberWhere } from '@/lib/plans/visible-members'
import { saysMoving } from '@/lib/workforce/help-request'

describe('anonymous by default for people who join a chamber or EDO through a link', () => {
  it('marks a self-join anonymous only for chambers and economic development organizations', () => {
    expect(selfJoinFields('CHAMBER', 'campaign')).toEqual({ joinedVia: 'campaign', anonymous: true })
    expect(selfJoinFields('ECONOMIC_DEVELOPMENT', 'seat')).toEqual({ joinedVia: 'seat', anonymous: true })
    expect(selfJoinFields('WORKFORCE_BOARD', 'seat')).toEqual({})
    expect(selfJoinFields('COLLEGE', 'come_home')).toEqual({})
    expect(selfJoinFields(null, 'suggested')).toEqual({})
  })
  it('offers the choice only to link joiners of a regional organization', () => {
    expect(offersNameChoice({ joinedVia: 'campaign' }, 'CHAMBER')).toBe(true)
    // Uploaded or invited by name: no choice, names stay as before.
    expect(offersNameChoice({ joinedVia: null }, 'CHAMBER')).toBe(false)
    expect(offersNameChoice({ joinedVia: 'campaign' }, 'WORKFORCE_BOARD')).toBe(false)
    expect(offersNameChoice(null, 'CHAMBER')).toBe(false)
  })
  it('ticking names them, unticking makes them anonymous again', () => {
    expect(nameChoiceFields(true)).toEqual({ anonymous: false })
    expect(nameChoiceFields(false)).toEqual({ anonymous: true })
  })
  it('never names an anonymous member in a feed item', () => {
    expect(staffName({ anonymous: true, firstName: 'Jordan' })).toBeNull()
    expect(staffName({ anonymous: false, firstName: 'Jordan' })).toBe('Jordan')
  })
  it('says how many are left off a list, as a count', () => {
    expect(anonymousNote(0)).toBeNull()
    expect(anonymousNote(1)).toContain('1 more person')
    expect(anonymousNote(3)).toContain('3 more people')
  })
  it('opens a case only for someone moving here', () => {
    expect(saysMoving({ intentNow: 'yes', journeyDetails: null, journey: null })).toBe(true)
    expect(saysMoving({ intentNow: 'maybe', journeyDetails: null, journey: null })).toBe(true)
    expect(saysMoving({ intentNow: 'no', journeyDetails: null, journey: 'EXPLORING_MOVE' })).toBe(false)
    expect(saysMoving({ intentNow: null, journeyDetails: null, journey: 'EXPLORING_MOVE' })).toBe(true)
    expect(saysMoving({ intentNow: null, journeyDetails: null, journey: 'LAID_OFF' })).toBe(false)
  })
})

describe('staff-facing named reads leave anonymous members out', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.institutionMember.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }])
  })
  it('a paid organization with no anonymous members has no limit', async () => {
    db.institutionMember.findFirst.mockResolvedValue(null)
    expect(await visibleMemberIds('i1', 'PAID')).toBeNull()
    expect(db.institutionMember.findFirst.mock.calls[0][0].where).toEqual({ institutionId: 'i1', anonymous: true })
  })
  it('a paid organization with an anonymous member lists only the named ones', async () => {
    db.institutionMember.findFirst.mockResolvedValue({ id: 'x' })
    expect(await visibleMemberIds('i1', 'PAID')).toEqual(['a', 'b'])
    expect(db.institutionMember.findFirst.mock.calls.length).toBe(1)
    expect(db.institutionMember.findMany.mock.calls[0][0].where).toMatchObject({ institutionId: 'i1', anonymous: false })
    expect(await visibleMemberWhere({ institution: { id: 'i1', plan: 'PAID' } }, 'memberId')).toEqual({ memberId: { in: ['a', 'b'] } })
  })
  it('the free plan never counts an anonymous member among the first named ones', async () => {
    await visibleMemberIds('i1', 'FREE')
    expect(db.institutionMember.findMany.mock.calls[0][0].where).toMatchObject({ anonymous: false })
  })
  it('a failed check never shows a name', async () => {
    db.institutionMember.findFirst.mockRejectedValue(new Error('down'))
    expect(await visibleMemberIds('i1', 'PAID')).toEqual(['a', 'b'])
  })
})
