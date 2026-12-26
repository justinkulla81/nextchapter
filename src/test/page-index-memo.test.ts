import { describe, expect, it, vi } from 'vitest'

// Vercel bills every data cache read by size (from 2027-01-29), so a page looks these whole-site lists up in memory.
const reads = vi.hoisted(() => ({ n: {} as Record<string, number> }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({
  unstable_cache: (_fn: unknown, key: string[]) => async () => {
    reads.n[key[0]] = (reads.n[key[0]] ?? 0) + 1
    return key[0].startsWith('conference') ? [['acme', [{ id: 'c1', role: 'SPONSOR' }]]] : ['/employers/acme']
  },
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/google/connection', () => ({ getAllGoogleConnections: async () => [], getValidAccessTokenFor: async () => '' }))

import { conferencesForEmployer } from '@/lib/events/conference-employers'
import { shownInSearch } from '@/lib/seo/shown-in-search'

describe('whole-site lists on employer pages', () => {
  it('reads each from the data cache once for many pages', async () => {
    expect(await conferencesForEmployer('Acme')).toEqual([{ id: 'c1', role: 'SPONSOR' }])
    expect(await conferencesForEmployer('Other')).toEqual([])
    expect(await shownInSearch('/employers/acme/')).toBe(true)
    expect(await shownInSearch('/employers/other')).toBe(false)
    expect(reads.n).toEqual({ 'conference-by-employer-v2': 1, 'shown-in-search-v1': 1 })
  })
})
