import { describe, expect, it } from 'vitest'
import { boardsForRun, flatFacets, splitFacet, usFacet, WORKDAY_GROUPS } from '@/lib/jobs/workday-national-rules'
import { NATIONAL_WORKDAY_BOARDS } from '@/lib/jobs/workday-national-boards'

const facets = [
  { facetParameter: 'jobFamilyGroup', values: [{ id: 'a', descriptor: 'Engineering', count: 1500 }, { id: 'b', descriptor: 'Sales', count: 1400 }] },
  { facetParameter: 'timeType', values: [{ id: 'ft', descriptor: 'Full time', count: 2900 }] },
  { facetParameter: 'locationMainGroup', values: [{ facetParameter: 'locationCountry', values: [{ id: 'us', descriptor: 'United States of America', count: 2500 }, { id: 'in', descriptor: 'India', count: 400 }] }] },
]

describe('national workday rules', () => {
  it('flattens nested facets', () => {
    expect(flatFacets(facets).map((f) => f.param)).toEqual(['jobFamilyGroup', 'timeType', 'locationCountry'])
  })
  it('finds the US country value', () => {
    expect(usFacet(facets)).toEqual({ param: 'locationCountry', id: 'us' })
    expect(usFacet([facets[0]])).toBeNull()
  })
  it('splits a site over the cap by a facet whose values are each under it', () => {
    expect(splitFacet(facets, 2900, 'locationCountry')).toEqual({ param: 'jobFamilyGroup', ids: ['a', 'b'] })
    expect(splitFacet([facets[1]], 2900)).toBeNull()
  })
  it('reads every board once per cycle, each site once', () => {
    const seen = new Set<string>()
    for (let h = 0; h < WORKDAY_GROUPS; h++) boardsForRun(NATIONAL_WORKDAY_BOARDS, new Date(Date.UTC(2026, 11, 19, h))).forEach((b) => seen.add(`${b.host}/${b.site}`))
    expect(seen.size).toBe(NATIONAL_WORKDAY_BOARDS.length)
  })
})
