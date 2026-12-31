import { describe, expect, it, vi } from 'vitest'

// The first list on a server that holds no board (first-board.ts, board-quick.ts): never the whole board while a member waits,
// and never a wait without an end.
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))

import { firstBoard } from '@/lib/jobs/first-board'
import { quickFunctionLabels, quickPlaces, wordPatterns } from '@/lib/jobs/board-quick-rules'
import { quickReadSql, searchConditions } from '@/lib/jobs/board-quick'
import { parseLocationQuery, parseSearchQuery } from '@/lib/jobs/board-search'
import { memberFunctions } from '@/lib/jobs/search-breadth'

const never = <T,>() => new Promise<T>(() => {})
const late = () => new Error('late')
const waits = { held: 10, quick: 10, full: 10 }

describe('which list comes first', () => {
  it('reads the quick list on a server that holds no board, and does not load the board', async () => {
    const full = vi.fn(async () => 'full')
    expect(await firstBoard({ held: false, full, quick: async () => 'quick', late })).toBe('quick')
    expect(full).not.toHaveBeenCalled()
  })
  it('ranks the held board when there is one', async () => {
    const quick = vi.fn(async () => 'quick')
    expect(await firstBoard({ held: true, full: async () => 'full', quick, late })).toBe('full')
    expect(quick).not.toHaveBeenCalled()
  })
  it('gives the quick list when the held board hangs or fails', async () => {
    expect(await firstBoard({ held: true, full: () => never<string>(), quick: async () => 'quick', late, waits })).toBe('quick')
    expect(await firstBoard({ held: true, full: async () => { throw new Error('x') }, quick: async () => 'quick', late, waits })).toBe('quick')
  })
  it('loads the board, once, when the quick list finds too little, fails or hangs', async () => {
    for (const quick of [async () => null, async () => { throw new Error('x') }, () => never<string | null>()]) {
      expect(await firstBoard<string>({ held: false, full: async () => 'full', quick, late, waits })).toBe('full')
    }
    const full = vi.fn(() => new Promise<string>((r) => setTimeout(() => r('full'), 25)))
    expect(await firstBoard<string>({ held: true, full, quick: async () => null, late, waits: { ...waits, full: 200 } })).toBe('full')
    expect(full).toHaveBeenCalledTimes(1)
  })
  it('ends in an error, not an endless wait, when nothing answers', async () => {
    await expect(firstBoard({ held: true, full: () => never<string>(), quick: () => never<string | null>(), late, waits })).rejects.toThrow('late')
  })
})

/** ILIKE as Postgres does it, for the patterns made here. */
const ilike = (text: string, pattern: string) =>
  new RegExp(`^${pattern.replace(/\\([\\%_])|([.*+?^${}()|[\]\\/])/g, (_, e, c) => `\\${e ?? c}`).replace(/%/g, '[\\s\\S]*')}$`, 'i').test(text)
const finds = (text: string, patterns: string[]) => patterns.some((p) => ilike(text, p))

describe('what the quick list looks up', () => {
  it('finds short words only as words', () => {
    const hr = wordPatterns(['hr'])
    for (const t of ['HR Director Acme', 'Director, HR Acme', 'Vice President HR, Benefits Acme', 'People (HR) Lead Acme']) expect(finds(t, hr)).toBe(true)
    for (const t of ['Chris Shrader Acme', 'Threat Analyst Acme']) expect(finds(t, hr)).toBe(false)
    expect(finds('Senior Marketing Manager', wordPatterns(['market']))).toBe(true)
  })
  it('finds a state by code or name, and a city by its own name', () => {
    const tx = quickPlaces(['TX'], null)
    expect(['Austin, TX', 'Dallas, Texas', 'US, TX, Plano'].every((l) => finds(l, tx))).toBe(true)
    expect(finds('Portland, OR', tx)).toBe(false)
    const austin = parseLocationQuery('Austin, TX')!
    expect(quickPlaces(austin.states, austin.city)).toEqual(['%austin%'])
  })
  it('matches a typed % or _ as itself', () => {
    expect(wordPatterns(['100%_'])).toEqual(['%100\\%\\_%'])
  })
  it("turns a profile's functions into the board's labels", () => {
    expect(quickFunctionLabels({ primaryFunction: 'marketing', secondaryFunction: 'People and HR' })).toEqual(['Marketing', 'Human Resources'])
    expect(quickFunctionLabels({ primaryFunction: 'Other' })).toEqual([])
    expect(memberFunctions(['Other']).size).toBe(0)
  })
  it('has no words to look up for a place or a work arrangement alone, and one condition per word otherwise', () => {
    const search = (q: string, loc = '') => ({ parsed: parseSearchQuery(q), location: parseLocationQuery(loc), remote: null })
    expect(searchConditions(search(''))).toBeNull()
    expect(searchConditions(search('', 'TX'))).toBeNull()
    expect(searchConditions(search('widget pricing', 'TX'))).toHaveLength(3)
    expect(searchConditions(search('company:Acme'))).toHaveLength(1)
  })
  it('is always limited, live jobs only', () => {
    const sql = quickReadSql({ rungs: ['DIRECTOR'], unknown: true }, [], 1500)
    expect(sql.sql).toContain('LIMIT')
    expect(sql.values).toEqual(['DIRECTOR', 1500])
    expect(sql.sql).toContain(`"archivedAt" IS NULL`)
  })
})
