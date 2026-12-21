import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { INDUSTRY_BUCKET_NAMES } from '@/lib/constants/industry-buckets'
import { PUBLIC_JOB_ROW_RULES_SQL } from '@/lib/jobs/public-job-page-server'
import { REGION_JOB_RULES_SQL } from '@/lib/regions/region-board-server'
import {
  boardFacets, boardPage, boardQuery, filterRegionJobs, isInternship, parseBoardFilter, payLabel, regionCountyOf, regionIndustryOf, type RegionJob,
} from '@/lib/regions/region-board'
import { REGIONS, regionBySlug, regionFromCampaign } from '@/lib/regions/regions'
import { arrivedFromDetails, arrivedFromForm, arrivedHiddenFields, parseArrivedFrom, placeStartHref } from '@/lib/onboarding/arrived-from'
import { aggregateRelocation, MIN_CELL, relocationForOrg, relocationIntentFrom, relocationIntentOf } from '@/lib/regions/relocation-intent'

const lou = regionBySlug('louisville-ky')!

describe('region config', () => {
  it('is One Louisville’s 12 counties in two states', () => {
    expect(lou.counties).toHaveLength(12)
    expect(new Set(lou.counties.map((c) => c.state))).toEqual(new Set(['KY', 'IN']))
    expect(new Set(lou.counties.map((c) => c.fips)).size).toBe(12)
    for (const c of lou.counties) expect(c.fips.startsWith(c.state === 'KY' ? '21' : '18')).toBe(true)
  })

  it('puts every industry bucket but Other in exactly one region industry', () => {
    for (const r of REGIONS) {
      const all = r.industries.flatMap((i) => i.buckets)
      expect(new Set(all).size).toBe(all.length)
      expect(new Set(all)).toEqual(new Set(INDUSTRY_BUCKET_NAMES.filter((b) => b !== 'Other')))
    }
  })

  it('reads a campaign link', () => {
    expect(regionFromCampaign({ utm_campaign: 'OneLouisville-spring' })?.slug).toBe('louisville-ky')
    expect(regionFromCampaign({ from: 'liveinlou_newsletter' })?.slug).toBe('louisville-ky')
    expect(regionFromCampaign({ utm_campaign: 'columbus' })).toBeNull()
    expect(regionFromCampaign({})).toBeNull()
  })
})

describe('placing jobs in the region', () => {
  it('places towns by county and leaves outside towns out', () => {
    expect(regionCountyOf(lou, 'KY', 'Louisville')).toBe('21111')
    expect(regionCountyOf(lou, 'KY', 'Elizabethtown')).toBe('21093')
    expect(regionCountyOf(lou, 'IN', 'New Albany')).toBe('18043')
    expect(regionCountyOf(lou, 'IN', 'Jeffersonville')).toBe('18019')
    expect(regionCountyOf(lou, 'KY', 'Lexington')).toBeNull()
    expect(regionCountyOf(lou, 'OH', 'Louisville')).toBeNull()
    expect(regionCountyOf(lou, 'KY', null)).toBeNull()
  })

  it('maps a job’s industry, bucket or crawler code, onto the region list', () => {
    expect(regionIndustryOf(lou, 'Healthcare & Hospital Systems')).toBe('healthcare')
    expect(regionIndustryOf(lou, 'logistics')).toBe('logistics')
    expect(regionIndustryOf(lou, null)).toBeNull()
    expect(regionIndustryOf(lou, 'nonsense')).toBeNull()
  })

  it('tells internships apart', () => {
    expect(isInternship('Finance Intern', null)).toBe(true)
    expect(isInternship('Summer Internship - Marketing', null)).toBe(true)
    expect(isInternship('Analyst', 'internship')).toBe(true)
    expect(isInternship('Internal Auditor', null)).toBe(false)
    expect(isInternship('International Sales Manager', 'full_time')).toBe(false)
  })

  it('reads the public allowlist with only the internship lines taken out', () => {
    const without = PUBLIC_JOB_ROW_RULES_SQL.sql
      .replace(`\n  AND ("employmentType" IS NULL OR "employmentType" NOT IN ('internship', 'co_op', 'coop'))`, '')
      .replace(`\n  AND title !~* '\\m(intern|interns|internships?|student trainee)\\M'`, '')
    expect(without).not.toBe(PUBLIC_JOB_ROW_RULES_SQL.sql)
    expect(REGION_JOB_RULES_SQL.sql).toBe(without)
  })
})

const job = (over: Partial<RegionJob>): RegionJob => ({ id: Math.random().toString(36).slice(2), title: 'Analyst', company: 'Acme', city: 'Louisville', state: 'KY', county: '21111', industry: 'healthcare', intern: false, ai: false, at: '2026-12-01T00:00:00.000Z', pay: null, ...over })

describe('board filters', () => {
  it('parses a URL safely', () => {
    expect(parseBoardFilter(lou, { county: '21111', industry: 'technology', kind: 'ai', page: '3' })).toEqual({ county: '21111', industry: 'technology', kind: 'ai', page: 3 })
    expect(parseBoardFilter(lou, { county: '99999', industry: 'x', kind: 'y', page: '-2' })).toEqual({ county: null, industry: null, kind: 'all', page: 1 })
    expect(parseBoardFilter(lou, { page: '9999' }).page).toBe(20)
  })

  it('builds one address per filter, defaults left out', () => {
    expect(boardQuery({ county: null, industry: null, kind: 'all', page: 1 })).toBe('')
    expect(boardQuery({ county: '21111', kind: 'internships', page: 2 })).toBe('?county=21111&kind=internships&page=2')
  })

  it('filters and counts each choice with the others kept', () => {
    const jobs = [
      job({ county: '21111', industry: 'healthcare' }),
      job({ county: '21111', industry: 'technology', ai: true }),
      job({ county: '18043', industry: 'healthcare', intern: true }),
      job({ county: '18043', industry: null }),
    ]
    const all = { county: null, industry: null, kind: 'all' as const }
    expect(filterRegionJobs(jobs, all)).toHaveLength(3) // internships are their own choice
    expect(filterRegionJobs(jobs, { ...all, kind: 'internships' })).toHaveLength(1)
    expect(filterRegionJobs(jobs, { ...all, kind: 'ai' })).toHaveLength(1)
    const f = boardFacets(jobs, { ...all, county: '21111' })
    expect(f.kinds).toEqual({ all: 2, internships: 0, ai: 1 })
    expect(f.counties).toEqual({ '21111': 2, '18043': 1 })
    expect(f.industries).toEqual({ healthcare: 1, technology: 1 })
  })

  it('pages within the cap', () => {
    const rows = Array.from({ length: 60 }, (_, i) => i)
    expect(boardPage(rows, 1, 25)).toEqual({ rows: rows.slice(0, 25), pages: 3 })
    expect(boardPage(rows, 9, 25).rows).toEqual(rows.slice(50))
    expect(boardPage([], 1, 25)).toEqual({ rows: [], pages: 1 })
  })

  it('labels pay', () => {
    expect(payLabel(80000, 110000, 'year')).toBe('$80k–$110k')
    expect(payLabel(25, null, 'hour')).toBe('From $25/hr')
    expect(payLabel(null, null, null)).toBeNull()
  })
})

describe('region sign-ups', () => {
  it('carries the region from the board into onboarding and back', () => {
    const href = placeStartHref({ situation: 'relocating', state: 'KY', area: 'Greater Louisville', from: 'top_region_louisville-ky', region: 'louisville-ky' })
    const a = parseArrivedFrom(Object.fromEntries(new URL(href, 'https://x.test').searchParams))!
    expect(a).toEqual({ state: 'KY', area: 'Greater Louisville', boardId: null, situation: 'relocating', region: 'louisville-ky', regionVia: 'board' })
    const fd = new FormData()
    for (const [k, v] of Object.entries(arrivedHiddenFields(a))) fd.set(k, v)
    expect(arrivedFromForm(fd)).toEqual(a)
    expect(arrivedFromDetails({ arrivedFrom: a })).toEqual(a)
  })

  it('fills the place from a campaign link that names only the region, and drops unknown regions', () => {
    expect(parseArrivedFrom({ rg: 'louisville-ky', rgv: 'campaign' })).toEqual({ state: 'KY', area: 'Greater Louisville', boardId: null, situation: null, region: 'louisville-ky', regionVia: 'campaign' })
    expect(parseArrivedFrom({ rg: 'atlantis' })).toBeNull()
    expect(parseArrivedFrom({ st: 'OH', rg: 'atlantis' })).toEqual({ state: 'OH', area: null, boardId: null, situation: null })
  })

  it('reads the answer, dropping when and who after a no', () => {
    const at = new Date('2026-12-21T00:00:00Z')
    const fields = (m: Record<string, string>) => (k: string) => m[k] ?? null
    expect(relocationIntentFrom(fields({}), 'louisville-ky', 'board', at)).toBeNull()
    expect(relocationIntentFrom(fields({ relocIntent: 'yes', relocTiming: '3_6', relocHousehold: 'partner_job' }), 'louisville-ky', 'board', at)).toEqual({ region: 'louisville-ky', intent: 'yes', timing: '3_6', household: 'partner_job', source: 'board', at: at.toISOString() })
    expect(relocationIntentFrom(fields({ relocIntent: 'no', relocTiming: '3_6' }), 'louisville-ky', 'campaign', at)?.timing).toBeNull()
    expect(relocationIntentFrom(fields({ relocIntent: 'maybe', relocTiming: 'soon' }), 'louisville-ky', 'board', at)?.timing).toBeNull()
    const saved = relocationIntentFrom(fields({ relocIntent: 'maybe', relocHousehold: 'family' }), 'louisville-ky', 'board', at)
    expect(relocationIntentOf({ relocationIntent: saved })).toEqual(saved)
    expect(relocationIntentOf({ relocationIntent: { region: 'x', intent: 'perhaps' } })).toBeNull()
  })

  it('shows an organization counts only, each at least MIN_CELL', () => {
    const rows = (n: number, r: { intent: 'yes' | 'maybe' | 'no'; timing?: '0_3' | '3_6' | '6_12' | 'not_sure' | null; household?: 'just_me' | 'partner_job' | 'family' | null }) =>
      Array.from({ length: n }, () => ({ intent: r.intent, timing: r.timing ?? null, household: r.household ?? null }))
    const small = aggregateRelocation(rows(MIN_CELL - 1, { intent: 'yes' }))
    expect(small.answered).toBeNull()
    expect(Object.values(small.intent).every((v) => v === null)).toBe(true)
    const big = aggregateRelocation([...rows(30, { intent: 'yes', timing: '0_3', household: 'just_me' }), ...rows(12, { intent: 'no' }), ...rows(3, { intent: 'maybe', timing: '3_6', household: 'family' })])
    expect(big.answered).toBe(45)
    expect(big.intent.maybe).toBeNull()
    // One small cell alone could be worked out from the total: the next smallest (no, 12) is withheld with it.
    expect(big.intent.no).toBeNull()
    expect(big.intent.yes).toBe(30)
    expect(big.timing['3_6']).toBeNull()
  })

  it('shows one person’s answer only with their consent', () => {
    const a = relocationIntentOf({ relocationIntent: { region: 'louisville-ky', intent: 'yes', timing: '0_3', household: 'just_me', source: 'board', at: '' } })
    expect(relocationForOrg(a, false)).toBeNull()
    expect(relocationForOrg(a, true)).toEqual(a)
  })
})
