import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ geo: null as unknown, sql: [] as string[] }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: (q: unknown) => q } }))
vi.mock('@/lib/db/statement-timeout', () => ({
  withStatementTimeout: async (q: { strings: string[] }) => {
    h.sql.push(q.strings.join('?'))
    return []
  },
}))
vi.mock('@/lib/jobs/search-breadth-server', () => ({ loadJobSocsFor: async () => ({}), memberBreadthVector: async () => ({ geo: h.geo }), loadBreadthClassifier: async () => null, loadJobSocs: async () => ({}), jobSocsHeld: () => false }))

import { quickSource } from '@/lib/jobs/board-quick'
import { boardLevelWindowWhere } from '@/lib/jobs/board-shortlist'

const ohio = { homeState: 'OH', relocation: new Set<string>(), addedCities: [], acceptsRemote: true, unknown: false }
const count = async (candidate: object, allDates = true) => {
  const source = quickSource({ candidate: candidate as never, search: null, functionLabel: null, postedWithinHours: null, allDates, ai: false, signals: false, industry: null })
  await source.rowsFrom(boardLevelWindowWhere(undefined, { window: { lo: 2, hi: 4 }, includeMidLevel: true, includeEarlyCareer: true }))
  return { dated: h.sql.every((q) => q.includes('"postedAt" >=')), partial: source.partial() }
}

beforeEach(() => {
  h.geo = ohio
  h.sql = []
})

describe('which dates a count reads', () => {
  it('reads every date when the field and a place are known, and is then not a sample', async () => {
    expect(await count({ primaryFunction: 'Finance' })).toEqual({ dated: false, partial: false })
  })
  it('reads only the last weeks without a place, or without a field, and is then a sample', async () => {
    expect(await count({ primaryFunction: 'Finance' }, false)).toEqual({ dated: true, partial: true })
    h.geo = { ...ohio, unknown: true }
    expect(await count({ primaryFunction: 'Operations' })).toEqual({ dated: true, partial: true })
    h.geo = ohio
    expect(await count({ primaryFunction: null })).toEqual({ dated: true, partial: true })
  })
})
