import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { looseTargets } from '@/lib/network/contacts-at-companies'
import { normalizeOrgName, orgNamesMatch } from '@/lib/text/org-name-match'

// The test each contact's employer goes through in SQL (matchLoosely), written out in TypeScript.
const matches = (name: string, employers: string[]) => {
  const keys = employers.map(normalizeOrgName).filter(Boolean)
  const { squashed, pattern } = looseTargets(keys)
  const v = normalizeOrgName(name)
  if (!v) return false
  return keys.includes(v) || squashed.includes(v.replace(/\s+/g, '')) || (pattern !== '' && v.length >= 4 && (pattern.includes(v) || new RegExp(pattern).test(v)))
}

describe('matching contacts to employers all at once', () => {
  const employers = ['Google LLC', 'AT&T Inc.', 'Carter Pierce', 'EY', 'Bank of America Corp', '3M', 'Meta', 'U.S. Bank', 'The Home Depot']
  const names = ['Google', 'Google Cloud', 'CarterPierce', 'EY', 'EY Parthenon', 'Bank of America', 'Bank', 'America', '3M Company', 'Metabase', 'Met', 'AT&T', 'Depot', 'Apple', 'Inc', '', 'ey bank', 'Pierce Bank']

  it('agrees with orgNamesMatch for every name', () => {
    for (const n of names) expect([n, matches(n, employers)]).toEqual([n, employers.some((e) => orgNamesMatch(n, e))])
  })

  it('matches nothing by containment when every employer name is short', () => {
    expect(looseTargets(['ey', '3m']).pattern).toBe('')
    expect(matches('Apple', ['EY', '3M'])).toBe(false)
  })
})
