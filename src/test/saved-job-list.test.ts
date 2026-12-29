import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { decodeJobList, encodeJobList, jobListKey } from '@/lib/jobs/saved-job-list'
import type { BoardShortlist } from '@/lib/jobs/board-shortlist'

const job = (id: string, companyName = `Co ${id}`) => ({ id, companyName }) as BoardShortlist['open'][number]
const board = (ids: string[]): BoardShortlist => ({
  open: ids.map((id) => job(id)),
  locked: [], openTotal: 50, lockedTotal: 0, freshOpenTotal: 3, lowCompetitionOpenTotal: 2,
  countByCompany: new Map([['co a', 4], ['someone else', 9]]),
  countByWorkType: { full_time: 50, contract: 0, part_time: 0, advisory: 0 } as BoardShortlist['countByWorkType'],
  breadth: {
    applied: 'narrow', narrowTotal: 5, wideTotal: 9, relevantTotal: 5, marketSize: 5, marketTier: null, extrasTotal: 0, goodMoreIds: ['z'], autoWidened: false,
    bridges: new Map([['b', { ring: 1, kind: 'function' as const, notes: ['near'] }]]), classifier: null,
  } as BoardShortlist['breadth'],
  dismiss: { hidden: 1, rules: null }, keptCounts: { all: 50, ai: 7 }, sourceCounts: { direct: 50, all: 80 },
})
// What the database hands back: plain JSON.
const stored = (b: BoardShortlist) => JSON.parse(JSON.stringify(encodeJobList(b))) as ReturnType<typeof encodeJobList>

describe('saved job list', () => {
  it('comes back in the same order with the same totals, whatever order the rows are read in', () => {
    const back = decodeJobList(stored(board(['a', 'b', 'c'])), [job('c'), job('a'), job('b')], null, null)!
    expect(back.open.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(back).toMatchObject({ openTotal: 50, keptCounts: { ai: 7 }, sourceCounts: { all: 80 }, breadth: { goodMoreIds: ['z'], narrowTotal: 5 } })
    expect(back.breadth.bridges.get('b')?.notes).toEqual(['near'])
    expect([...back.countByCompany]).toEqual([['co a', 4]])
  })

  it('leaves out a job that closed since, and one the member passed on since', () => {
    const rules = { hidden: (p: { id: string }) => p.id === 'a' } as unknown as BoardShortlist['dismiss']['rules']
    const back = decodeJobList(stored(board(['a', 'b', 'c', 'd'])), [job('a'), job('c'), job('d')], null, rules)!
    expect(back.open.map((p) => p.id)).toEqual(['c', 'd'])
    expect(back.openTotal).toBe(48)
    expect(back.breadth.bridges.size).toBe(0)
  })

  it('is not used when most of its jobs have closed', () => {
    expect(decodeJobList(stored(board(['a', 'b', 'c'])), [job('a')], null, null)).toBeNull()
    expect(decodeJobList(stored(board(['a'])), [], null, null)).toBeNull()
  })

  it('belongs to one view: anything that changes the jobs changes the key, the order it is given in does not', () => {
    expect(jobListKey({ a: 1, b: ['x'] })).toBe(jobListKey({ b: ['x'], a: 1 }))
    expect(jobListKey({ a: 1, b: ['x'] })).not.toBe(jobListKey({ a: 1, b: ['y'] }))
  })
})
