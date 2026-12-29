import { beforeEach, describe, expect, it, vi } from 'vitest'

// A cold server with only an old snapshot (board-shortlist.ts sharedBoard): a waiting member gets it and the replacement is read
// behind them; everyone else (the emails) waits for the replacement.
vi.mock('server-only', () => ({}))
const state = vi.hoisted(() => ({ reads: 0, tasks: [] as (() => Promise<void>)[] }))
const row = (id: string) => ({ id, title: 'Controller', companyName: 'Acme', location: 'Austin, TX', level: null, postedAt: new Date(), createdAt: new Date() })

vi.mock('@/lib/prisma', () => ({
  prisma: { boardLightRow: { findMany: vi.fn(async (q: { select: Record<string, boolean> }) => (Object.keys(q.select).length === 1 ? (state.reads++, [{ id: 'new' }]) : [{ ...row('new'), expiresAt: null }])) } },
}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/jobs/ghost-risk-data', () => ({ getClosedPostingCounts: async () => new Map(), getStillListedDirect: async () => new Map() }))
vi.mock('@/lib/jobs/board-light-rows', async (orig) => ({ ...(await orig<object>()), boardLightRowsReady: async () => true, mirrorCanAnswer: () => true }))
vi.mock('@/lib/jobs/search-breadth-server', () => ({ loadJobSocs: async () => ({}), jobSocsHeld: () => true, loadBreadthClassifier: async () => null }))
vi.mock('@/lib/jobs/board-snapshot-codec', () => ({
  encodeBoardPart: (p: unknown) => p,
  decodeBoardPart: () => ({ rows: [row('old')], expires: [null], priors: [0], kind: 'kept' }),
}))
vi.mock('@/lib/jobs/board-snapshot', () => {
  const HOUR = 60 * 60_000
  return {
    REFRESH_GRACE_MS: 24 * HOUR,
    snapshotsDisabled: () => false,
    boardFingerprint: async () => 'now',
    claimSnapshotRefresh: async () => true,
    readManifest: async (kind: string) => ({ kind, at: Date.now() - 5 * HOUR, fullAt: Date.now() - 5 * HOUR, rows: 1, parts: ['p'], fingerprint: 'then' }),
    snapshotUsable: (m: { at: number }, _f: string, o: { freshMs: number }) => Date.now() - m.at < o.freshMs,
    eachPart: async (_m: unknown, take: (p: unknown, i: number) => boolean) => take({}, 0),
    inBackground: (t: () => Promise<void>) => void state.tasks.push(t),
    writeSnapshot: async () => undefined,
  }
})

const market = async () => {
  vi.resetModules()
  state.reads = 0
  state.tasks = []
  return import('@/lib/jobs/board-shortlist')
}

describe('a cold server whose last board snapshot is past its usual age', () => {
  beforeEach(() => vi.spyOn(Math, 'random').mockReturnValue(0))

  it('gives a waiting member the old one without reading the changed rows, then replaces it', async () => {
    const m = await market()
    expect((await m.loadSharedBoardForTest(true)).map((r) => r.id)).toEqual(['old'])
    expect(state.reads).toBe(0)
    expect(m.boardHeld()).toBe(true)
    await state.tasks[0]()
    expect(state.reads).toBe(1)
    expect((await m.loadSharedBoardForTest(true)).map((r) => r.id)).toEqual(['new', 'old'])
  })

  it('makes a caller that needs the current board wait for it, on its own or behind a member', async () => {
    const alone = await market()
    expect((await alone.loadSharedBoardForTest(false)).map((r) => r.id)).toEqual(['new', 'old'])
    const both = await market()
    const [member, email] = await Promise.all([both.loadSharedBoardForTest(true), both.loadSharedBoardForTest(false)])
    expect(member.map((r) => r.id)).toEqual(['old'])
    expect(email.map((r) => r.id)).toEqual(['new', 'old'])
    expect((await both.loadSharedBoardForTest(false)).map((r) => r.id)).toEqual(['new', 'old'])
  })
})

it('only Find a job may be answered from an older board', async () => {
  const { execFileSync } = await import('node:child_process')
  const users = execFileSync('grep', ['-rlE', 'staleOk: true', 'src/app', 'src/lib', 'src/components'], { encoding: 'utf8' }).trim().split('\n')
  expect(users).toEqual(['src/app/dashboard/find-my-job/page.tsx'])
})
