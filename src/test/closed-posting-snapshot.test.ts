import { beforeEach, describe, expect, it, vi } from 'vitest'

// The closed-postings map is read from the nightly snapshot; grouping the closed postings (16-25 s on a cold instance) is the fallback only.
const db = vi.hoisted(() => ({
  findFirst: vi.fn(),
  create: vi.fn(),
  findMany: vi.fn(),
  deleteMany: vi.fn(),
  groupBy: vi.fn(),
  grouped: vi.fn(),
  last: null as unknown,
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    closedPostingSnapshot: {
      // The data is read by id after the newest snapshot's id: findUnique hands back the data of the row findFirst just gave.
      findFirst: (...args: unknown[]) => (db.last = db.findFirst(...args)),
      findUnique: async () => {
        const r = (await db.last) as { data?: unknown } | null | undefined
        return r ? { data: r.data } : null
      },
      create: db.create, findMany: db.findMany, deleteMany: db.deleteMany },
    exclusiveJobPosting: { groupBy: db.groupBy },
  },
}))
// groupClosedPostings hands rows over a slice at a time; the mock's resolved value is handed over as two slices.
vi.mock('@/lib/jobs/board-light-rows', () => ({
  CLOSED_GROUP_SLICES: 2,
  groupClosedPostings: async (onSlice: (rows: unknown[], slice: number) => Promise<void>) => {
    const rows = ((await db.grouped()) ?? []) as unknown[]
    const half = Math.ceil(rows.length / 2)
    await onSlice(rows.slice(0, half), 0)
    await onSlice(rows.slice(half), 1)
  },
}))

const DAY = 24 * 60 * 60 * 1000
const load = async () => {
  vi.resetModules()
  return import('@/lib/jobs/ghost-risk-data')
}

beforeEach(() => {
  for (const f of [db.findFirst, db.create, db.findMany, db.deleteMany, db.groupBy, db.grouped]) f.mockReset()
  db.last = null
  db.groupBy.mockResolvedValue([])
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getClosedPostingCounts', () => {
  it('reads the newest snapshot and does not group the closed postings', async () => {
    db.findFirst.mockResolvedValue({ computedAt: new Date(Date.now() - DAY), data: { 'acme|controller|austin, tx': 3 } })
    const { getClosedPostingCounts } = await load()
    const counts = await getClosedPostingCounts()
    expect(counts.get('acme|controller|austin, tx')).toBe(3)
    expect(db.grouped).not.toHaveBeenCalled()
  })

  it('groups the closed postings itself when there is no snapshot yet', async () => {
    db.findFirst.mockResolvedValue(null)
    db.grouped.mockResolvedValue([{ companyName: 'Acme', title: 'Controller', location: 'Austin, TX', count: 2 }])
    const { getClosedPostingCounts } = await load()
    expect((await getClosedPostingCounts()).get('acme|controller|austin, tx')).toBe(2)
    expect(db.grouped).toHaveBeenCalledTimes(1)
  })

  it('keeps using a snapshot a week old, so a failing nightly job does not send every instance to group the closed postings', async () => {
    db.findFirst.mockResolvedValue({ computedAt: new Date(Date.now() - 7 * DAY), data: { 'acme|controller|': 5 } })
    const { getClosedPostingCounts } = await load()
    expect((await getClosedPostingCounts()).get('acme|controller|')).toBe(5)
    expect(db.grouped).not.toHaveBeenCalled()
  })

  it('does not trust a snapshot older than two weeks', async () => {
    db.findFirst.mockResolvedValue({ computedAt: new Date(Date.now() - 15 * DAY), data: { stale: 9 } })
    db.grouped.mockResolvedValue([])
    const { getClosedPostingCounts } = await load()
    const counts = await getClosedPostingCounts()
    expect(counts.has('stale')).toBe(false)
    expect(db.grouped).toHaveBeenCalledTimes(1)
  })

  it('falls back to grouping when the snapshot cannot be read (for example the table is missing)', async () => {
    db.findFirst.mockRejectedValue(new Error('relation "ClosedPostingSnapshot" does not exist'))
    db.grouped.mockResolvedValue([{ companyName: 'Acme', title: 'Controller', location: null, count: 1 }])
    const { getClosedPostingCounts } = await load()
    expect((await getClosedPostingCounts()).get('acme|controller|')).toBe(1)
  })

  it('ignores a snapshot whose data is not an object', async () => {
    db.findFirst.mockResolvedValue({ computedAt: new Date(), data: [1, 2] })
    db.grouped.mockResolvedValue([])
    const { getClosedPostingCounts } = await load()
    await getClosedPostingCounts()
    expect(db.grouped).toHaveBeenCalledTimes(1)
  })

  it('holds the answer, so a second call neither reads nor groups again', async () => {
    db.findFirst.mockResolvedValue({ computedAt: new Date(), data: { a: 1 } })
    const { getClosedPostingCounts } = await load()
    await getClosedPostingCounts()
    await getClosedPostingCounts()
    expect(db.findFirst).toHaveBeenCalledTimes(1)
  })
})

describe('rebuildClosedPostingSnapshot', () => {
  it('groups once, stores the map as an object, and prunes all but the newest three', async () => {
    db.grouped.mockResolvedValue([
      { companyName: 'Acme', title: 'Controller', location: 'Austin, TX', count: 2 },
      { companyName: 'Beta  Co', title: 'Analyst', location: null, count: 1 },
    ])
    db.findMany.mockResolvedValue([{ id: 'old1' }, { id: 'old2' }])
    const { rebuildClosedPostingSnapshot } = await load()
    const result = await rebuildClosedPostingSnapshot()
    expect(result).toEqual({ keys: 2 })
    const stored = db.create.mock.calls[0][0].data.data
    expect(stored.v).toBe(2)
    expect(typeof stored.gz).toBe('string')
    const { unpackClosedPostingCounts } = await load()
    expect(Object.fromEntries(unpackClosedPostingCounts(stored)!)).toEqual({ 'acme|controller|austin, tx': 2, 'beta co|analyst|': 1 })
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 3 }))
    expect(db.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['old1', 'old2'] } } })
  })

  it('reports each step as it finishes, so a stalled run names its step', async () => {
    db.grouped.mockResolvedValue([])
    db.findMany.mockResolvedValue([])
    const { rebuildClosedPostingSnapshot } = await load()
    const steps: string[] = []
    await rebuildClosedPostingSnapshot((step) => {
      steps.push(step)
    })
    expect(steps).toEqual(['grouped slice 1 of 2', 'grouped slice 2 of 2', 'grouped', 'packed', 'stored', 'pruned'])
  })

  it('reads a packed snapshot the nightly job wrote, and an older plain-object one', async () => {
    const { packClosedPostingCounts } = await load()
    db.findFirst.mockResolvedValue({ computedAt: new Date(), data: packClosedPostingCounts(new Map([['acme|controller|', 4]])) })
    const { getClosedPostingCounts } = await load()
    expect((await getClosedPostingCounts()).get('acme|controller|')).toBe(4)
    expect(db.grouped).not.toHaveBeenCalled()
  })

  it('removes a collapsed duplicate from the stored counts, as the live grouping does', async () => {
    db.grouped.mockResolvedValue([{ companyName: 'Acme', title: 'Controller', location: 'Austin, TX', count: 2 }])
    db.groupBy.mockResolvedValue([{ companyName: 'Acme', title: 'Controller', location: 'Austin, TX', _count: { _all: 2 } }])
    db.findMany.mockResolvedValue([])
    const { rebuildClosedPostingSnapshot } = await load()
    expect(await rebuildClosedPostingSnapshot()).toEqual({ keys: 0 })
    expect(db.deleteMany).not.toHaveBeenCalled()
  })
})

describe('computeClosedPostingCounts: only the counts a reader can use', () => {
  it('drops a single closure no live posting shares, and keeps one a live posting shares', async () => {
    db.grouped.mockResolvedValue([
      { companyName: 'acme', title: 'controller', location: 'austin, tx', count: 1, live: false },
      { companyName: 'acme', title: 'analyst', location: 'austin, tx', count: 1, live: true },
      { companyName: 'acme', title: 'buyer', location: '', count: 2, live: false },
    ])
    const { computeClosedPostingCounts } = await load()
    const counts = await computeClosedPostingCounts()
    expect(counts.has('acme|controller|austin, tx')).toBe(false)
    expect(counts.get('acme|analyst|austin, tx')).toBe(1)
    expect(counts.get('acme|buyer|')).toBe(2)
  })

  it('drops a key brought down to one closure by a collapsed duplicate when no live posting shares it', async () => {
    db.grouped.mockResolvedValue([
      { companyName: 'acme', title: 'buyer', location: '', count: 2, live: false },
      { companyName: 'acme', title: 'clerk', location: '', count: 2, live: true },
    ])
    db.groupBy.mockResolvedValue([
      { companyName: 'Acme', title: 'Buyer', location: null, _count: { _all: 1 } },
      { companyName: 'Acme', title: 'Clerk', location: null, _count: { _all: 1 } },
    ])
    const { computeClosedPostingCounts } = await load()
    const counts = await computeClosedPostingCounts()
    expect(counts.has('acme|buyer|')).toBe(false)
    expect(counts.get('acme|clerk|')).toBe(1)
  })
})

describe('getClosedPostingCounts: the same snapshot is not read again', () => {
  it('reuses the unpacked map (same object) while the newest snapshot is the same row', async () => {
    db.findFirst.mockResolvedValue({ id: 's1', computedAt: new Date(Date.now() - DAY), data: { 'acme|controller|': 3 } })
    vi.useFakeTimers()
    try {
      const { getClosedPostingCounts } = await load()
      const first = await getClosedPostingCounts()
      vi.advanceTimersByTime(61 * 60 * 1000)
      const second = await getClosedPostingCounts()
      expect(second).toBe(first)
    } finally {
      vi.useRealTimers()
    }
  })
})
