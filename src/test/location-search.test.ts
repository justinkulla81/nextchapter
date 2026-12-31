import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { codePatterns, typedPlace } from '@/lib/jobs/location-search'
import { classifyLocation } from '@/lib/jobs/us-location'
import { US_STATES } from '@/lib/constants/us-states'

/** The same pattern in JavaScript: Postgres writes a word's start and end as \m and \M. */
const re = (pattern: string, flags = 'i') => new RegExp(pattern.replace(/\\m/g, '\\b').replace(/\\M/g, '\\b').replace(/\[\^\[:alnum:\]\]/g, '[^a-zA-Z0-9]'), flags)
const finds = (typed: string, location: string) => {
  const p = typedPlace(typed)!
  if (p.city) return re(p.pattern).test(location)
  const [capitals, afterComma] = codePatterns(p.code)
  return re(capitals, '').test(location) || re(afterComma).test(location) || re(p.pattern).test(location)
}

describe('a typed place', () => {
  it('finds every state by its code and by its name, both ways, alone and after a city', () => {
    for (const { code, name } of US_STATES) {
      for (const typed of [code, name, code.toLowerCase(), `, ${code}`]) {
        expect(typedPlace(typed), typed).toMatchObject({ city: null, code })
        for (const l of [`Springfield, ${code}`, `Springfield, ${name}`, `Springfield, ${name}, United States`, name]) expect(finds(typed, l), `${typed} in ${l}`).toBe(true)
      }
      for (const typed of [`Springfield, ${code}`, `Springfield, ${name}`, `springfield ${code}`]) {
        expect(typedPlace(typed), typed).toMatchObject({ city: typed.slice(0, 11), code })
        for (const l of [`Springfield, ${code}`, `Springfield, ${name}, USA`, `US-${code}-Springfield`, `${name} - Springfield`]) expect(finds(typed, l), `${typed} in ${l}`).toBe(true)
      }
    }
  })

  it('finds Louisville, Kentucky and not the other Louisvilles', () => {
    for (const l of ['Louisville, KY', 'Louisville, Kentucky, United States', 'KY - Louisville', 'Lexington, KY; Louisville, Kentucky']) expect(finds('Louisville, KY', l), l).toBe(true)
    for (const l of ['Louisville, CO', 'Louisville, Colorado', 'Louisville, Georgia, United States', 'Lexington, KY', 'Cincinnati, OH']) expect(finds('Louisville, KY', l), l).toBe(false)
  })

  it('does not take a place that only shares a state’s name', () => {
    for (const [typed, l] of [['KS', 'Kansas City, MO'], ['KS', 'Kansas City, Missouri'], ['KS', 'Little Rock, Arkansas'], ['WA', 'Washington, DC'], ['WA', 'Washington, D.C.'], ['WA', 'Washington DC'], ['VA', 'Charleston, West Virginia'], ['IN', 'Indiana, PA'], ['IN', 'NYC or Palo Alto (in office)'], ['OR', 'Santa Clara, CA or Remote'], ['GA', 'Gainesville, FL'], ['GA', 'Detroit, Michigan'], ['Columbus, GA', 'Columbus, Ohio | Alpharetta, Georgia']]) expect(finds(typed, l), `${typed} in ${l}`).toBe(false)
    for (const [typed, l] of [['KS', 'Kansas City, KS'], ['WV', 'Charleston, West Virginia'], ['VA', 'Virginia Beach, VA'], ['DC', 'Washington, D.C.'], ['Washington, DC', 'Washington, D.C., United States'], ['Washington, D.C.', 'Washington, DC'], ['NY', 'New York City, New York']]) expect(finds(typed, l), `${typed} in ${l}`).toBe(true)
  })

  it('leaves a place with no state in it alone', () => {
    for (const t of ['Louisville', 'Remote', 'Kansas City', 'Denver metro', 'US', 'Chicago', 'Boca', '']) expect(typedPlace(t), t).toBeNull()
  })

  it('jobs in the state of Georgia are not dropped as the country', () => {
    for (const l of ['Atlanta, Georgia', 'Georgia', 'Savannah, Georgia, United States']) expect(classifyLocation(l), l).not.toBe('non_us')
  })
})
