import { describe, expect, it } from 'vitest'
import { INDUSTRY_BUCKET_NAMES } from '@/lib/constants/industry-buckets'
import {
  BOARD_MIN_CHOICE, EMPTY_FILTER, RETIRED_INDUSTRIES, activeChips, alertFilter, boardChoices, boardFacets, boardQuery, filterRegionJobs, parseBoardFilter, regionIndustryOf, savedSearchLabel, type RegionJob,
} from '@/lib/regions/region-board'
import { alertMatches } from '@/lib/regions/board-owner'
import { BOARD_ROLES, rolesOfTitle, titleHasRole } from '@/lib/regions/board-roles'
import { regionBySlug } from '@/lib/regions/regions'

const lou = regionBySlug('louisville-ky')!
let n = 0
const job = (over: Partial<RegionJob>): RegionJob => ({ id: `j${n++}`, title: 'Analyst', company: 'Acme', city: 'Louisville', state: 'KY', county: '21111', industry: null, intern: false, ai: false, at: '2026-12-01T00:00:00.000Z', pay: null, ...over })

describe('One Louisville’s industry list', () => {
  it('offers the five target industries as their own choices', () => {
    const byLabel = Object.fromEntries(lou.industries.map((i) => [i.label, i.buckets]))
    expect(byLabel['Automotive']).toEqual(['Automotive & Mobility'])
    expect(byLabel['Defense and aerospace']).toEqual(['Aerospace & Defense'])
    expect(byLabel['Logistics and distribution']).toEqual(['Transportation & Logistics'])
    expect(byLabel['Life sciences']).toEqual(['Pharmaceuticals & Biotech', 'Medical Devices'])
    expect(byLabel['Food and beverage']).toEqual(['Agriculture & Food Production', 'Consumer Packaged Goods'])
    expect(byLabel['Healthcare']).toEqual(['Healthcare & Hospital Systems'])
    expect(byLabel['Manufacturing (other)']).toEqual(['Manufacturing & Industrial'])
  })

  it('puts every bucket but Other in exactly one entry, with unique slugs', () => {
    const all = lou.industries.flatMap((i) => i.buckets)
    expect(all.length).toBe(new Set(all).size)
    expect(new Set(all)).toEqual(new Set(INDUSTRY_BUCKET_NAMES.filter((b) => b !== 'Other')))
    expect(new Set(lou.industries.map((i) => i.slug)).size).toBe(lou.industries.length)
    for (const b of all) expect(lou.industries.filter((i) => i.buckets.includes(b))).toHaveLength(1)
  })

  it('classifies jobs into the new entries', () => {
    expect(regionIndustryOf(lou, 'Automotive & Mobility')).toBe('automotive')
    expect(regionIndustryOf(lou, 'Aerospace & Defense')).toBe('aerospace-defense')
    expect(regionIndustryOf(lou, 'Pharmaceuticals & Biotech')).toBe('life-sciences')
    expect(regionIndustryOf(lou, 'Medical Devices')).toBe('life-sciences')
    expect(regionIndustryOf(lou, 'Agriculture & Food Production')).toBe('food-beverage')
    expect(regionIndustryOf(lou, 'Manufacturing & Industrial')).toBe('manufacturing')
    expect(regionIndustryOf(lou, 'Healthcare & Hospital Systems')).toBe('healthcare')
  })
})

describe('retired industry slugs', () => {
  it('never reuse a live slug, and split only into live ones', () => {
    for (const [slug, r] of Object.entries(RETIRED_INDUSTRIES)) {
      expect(lou.industries.some((i) => i.slug === slug)).toBe(false)
      for (const s of r.into) expect(lou.industries.some((i) => i.slug === s)).toBe(true)
    }
  })

  it('keeps an old manufacturing link filtering to every part it was split into', () => {
    const jobs = [
      job({ industry: 'automotive' }), job({ industry: 'aerospace-defense' }), job({ industry: 'food-beverage' }), job({ industry: 'manufacturing' }),
      job({ industry: 'life-sciences' }), job({ industry: 'healthcare' }), job({ industry: null }),
    ]
    const f = parseBoardFilter(lou, { industry: 'advanced-manufacturing' })
    expect(f.industry).toBe('advanced-manufacturing')
    expect(boardQuery(f)).toBe('?industry=advanced-manufacturing')
    expect(filterRegionJobs(jobs, f).map((j) => j.industry)).toEqual(['automotive', 'aerospace-defense', 'food-beverage', 'manufacturing'])
    expect(boardFacets(jobs, f).industries['advanced-manufacturing']).toBe(4)
    // It stays offered (and named on its chip) while chosen, and is not offered otherwise.
    const many = Array.from({ length: BOARD_MIN_CHOICE }, () => job({ industry: 'automotive' }))
    expect(boardChoices(many, lou, f).industries.at(-1)).toEqual({ slug: 'advanced-manufacturing', label: 'Manufacturing, including food, beverage and bourbon' })
    expect(boardChoices(many, lou, EMPTY_FILTER).industries.map((i) => i.slug)).toEqual(['automotive'])
    expect(activeChips(f, lou).map((c) => c.label)).toEqual(['Manufacturing, including food, beverage and bourbon'])
    // Saved searches and keyword alerts on the old slug keep matching.
    expect(alertFilter(lou, { searchQ: 'industry=advanced-manufacturing', industry: 'advanced-manufacturing' }).industry).toBe('advanced-manufacturing')
    expect(savedSearchLabel(alertFilter(lou, { searchQ: 'q=engineer&industry=advanced-manufacturing', industry: '' }), lou)).toBe('engineer · Manufacturing, including food, beverage and bourbon')
    expect(alertMatches({ title: 'Engineer', company: 'Ford', industry: 'automotive', intern: false }, { keyword: 'engineer', industry: 'advanced-manufacturing' })).toBe(true)
    expect(alertMatches({ title: 'Engineer', company: 'Norton', industry: 'healthcare', intern: false }, { keyword: 'engineer', industry: 'advanced-manufacturing' })).toBe(false)
  })
})

describe('role quick picks', () => {
  const yes = (role: (typeof BOARD_ROLES)[number]['key'], titles: string[]) => {
    for (const t of titles) expect(titleHasRole(t, role), t).toBe(true)
  }
  const no = (role: (typeof BOARD_ROLES)[number]['key'], titles: string[]) => {
    for (const t of titles) expect(titleHasRole(t, role), t).toBe(false)
  }

  it('reads engineering titles', () => {
    yes('engineering', ['Manufacturing Engineer', 'Senior Process Engineer II', 'Software Engineer (Hybrid)', 'Director of Engineering', 'Engineering Technician', 'Quality Engineers'])
    no('engineering', ['Sales Engineer', 'Pre-Sales Engineer', 'Building Engineer', 'Stationary Engineer', 'Maintenance Engineer - Nights', 'Engagement Manager', 'Registered Nurse'])
  })

  it('reads logistics and distribution management titles', () => {
    yes('logistics-management', ['Distribution Center Manager', 'Warehouse Supervisor', 'Director of Supply Chain', 'Transportation Manager', 'Logistics Lead', 'Inventory Control Supervisor', 'VP, Fulfillment Operations', 'Materials Management Supervisor'])
    no('logistics-management', ['Warehouse Associate', 'Forklift Operator', 'Logistics Coordinator', 'Supply Chain Analyst', 'Project Manager', 'Shipping Clerk'])
  })

  it('reads lab and science titles', () => {
    yes('lab-science', ['Laboratory Technician', 'Medical Lab Scientist', 'Research Scientist II', 'Quality Control Chemist', 'Chemist', 'Microbiologist', 'Research Associate, Biology', 'Quality Control Analyst', 'Histotechnologist'])
    no('lab-science', ['Data Scientist', 'Senior Computer Scientist', 'Labor Relations Manager', 'Collaboration Lead', 'Registered Nurse', 'Radiologic Technologist'])
  })

  it('gives each title its picks in list order, most none', () => {
    expect(rolesOfTitle('Logistics Engineering Manager')).toEqual(['engineering', 'logistics-management'])
    expect(rolesOfTitle('Staff Accountant')).toEqual([])
  })

  it('filters, counts and round-trips in the URL with the other filters', () => {
    const jobs = [
      job({ title: 'Process Engineer', roles: ['engineering'], industry: 'automotive' }),
      job({ title: 'Lab Technician', roles: ['lab-science'], industry: 'life-sciences', county: '18043' }),
      job({ title: 'Warehouse Manager', roles: ['logistics-management'], industry: 'logistics' }),
      job({ title: 'Accountant' }),
    ]
    const f = parseBoardFilter(lou, { role: 'engineering', industry: 'automotive', county: '21111' })
    expect(f.role).toBe('engineering')
    expect(boardQuery(f)).toBe('?county=21111&industry=automotive&role=engineering')
    expect(parseBoardFilter(lou, Object.fromEntries(new URLSearchParams(boardQuery(f).slice(1))))).toEqual(f)
    expect(filterRegionJobs(jobs, f)).toHaveLength(1)
    expect(filterRegionJobs(jobs, { ...EMPTY_FILTER, role: 'lab-science', county: '21111' })).toHaveLength(0)
    expect(boardFacets(jobs, EMPTY_FILTER).roles).toEqual({ engineering: 1, 'lab-science': 1, 'logistics-management': 1 })
    expect(boardFacets(jobs, { ...EMPTY_FILTER, role: 'engineering' }).roles).toEqual({ engineering: 1, 'lab-science': 1, 'logistics-management': 1 })
    expect(activeChips(f, lou).map((c) => c.label)).toEqual(['Jefferson County', 'Automotive', 'Engineering'])
    // Unknown roles, and roles a region does not offer, are dropped.
    expect(parseBoardFilter(lou, { role: 'astronaut' }).role).toBeNull()
    expect(parseBoardFilter({ ...lou, rolePicks: undefined }, { role: 'engineering' }).role).toBeNull()
  })
})
