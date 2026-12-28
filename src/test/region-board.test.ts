import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { INDUSTRY_BUCKET_NAMES } from '@/lib/constants/industry-buckets'
import { PUBLIC_JOB_ROW_RULES_SQL } from '@/lib/jobs/public-job-page-server'
import { REGION_JOB_RULES_SQL } from '@/lib/regions/region-board-server'
import {
  EMPTY_FILTER, BOARD_LEVELS, BOARD_MIN_CHOICE, activeChips, boardChoices, industryFromSoc, industryNote, pagerPages, alertFilter, annualPay, boardFacets, boardLevelOf, boardPage, boardQuery, boardWorkOf, filterRegionJobs, isFiltered, isInternship, isSavedSearch,
  metroTownName, parseBoardFilter, payCompareLabel, payLabel, regionCountyOf, regionIndustryOf, savedSearchLabel, savedSearchQuery, sortByFit, type RegionJob,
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
    expect(parseBoardFilter(lou, { county: '21111', industry: 'technology', kind: 'ai', page: '3' })).toEqual({ ...EMPTY_FILTER, county: '21111', industry: 'technology', kind: 'ai', page: 3 })
    expect(parseBoardFilter(lou, { county: '99999', industry: 'x', kind: 'y', page: '-2' })).toEqual(EMPTY_FILTER)
    expect(parseBoardFilter(lou, { page: '9999' }).page).toBe(800)
    expect(parseBoardFilter(lou, { page: '111' }).page).toBe(111)
    // Food and beverage is its own choice again (One Louisville's target industries, 2026-12-23); the retired, split manufacturing
    // group keeps its slug, so its old links and alerts still filter (region-board-industries.test.ts).
    expect(parseBoardFilter(lou, { industry: 'food-beverage' }).industry).toBe('food-beverage')
    expect(alertFilter(lou, { searchQ: 'chemist', industry: 'advanced-manufacturing' }).industry).toBe('advanced-manufacturing')
    expect(parseBoardFilter(lou, { q: '  senior   nurse ', level: 'senior', work: 'remote', posted: '7', minpay: '80000', paid: '1', reloc: '1', member: '1', featured: '1', sort: 'fit', from: '16980' })).toEqual({
      ...EMPTY_FILTER, q: 'senior nurse', level: 'senior', work: 'remote', posted: '7', minPay: 80000, paid: true, reloc: true, member: true, featured: true, sort: 'fit', from: '16980',
    })
    // Values not on the lists are dropped, never passed through.
    expect(parseBoardFilter(lou, { level: 'boss', work: 'moon', posted: '3', minpay: '55555', paid: 'yes', sort: 'pay', from: 'chicago' })).toEqual(EMPTY_FILTER)
    expect(parseBoardFilter(lou, { q: 'x'.repeat(200) }).q).toHaveLength(60)
  })

  it('builds one address per filter, defaults left out, keys in one order', () => {
    expect(boardQuery(EMPTY_FILTER)).toBe('')
    expect(isFiltered(EMPTY_FILTER)).toBe(false)
    expect(boardQuery({ county: '21111', kind: 'internships', page: 2 })).toBe('?county=21111&kind=internships&page=2')
    const f = parseBoardFilter(lou, { paid: '1', q: 'nurse', level: 'mid', county: '21111', from: '16980' })
    expect(boardQuery(f)).toBe('?q=nurse&county=21111&level=mid&paid=1&from=16980')
    // A URL round-trips to the same filter, so every combination is a shareable address.
    expect(parseBoardFilter(lou, Object.fromEntries(new URLSearchParams(boardQuery(f).slice(1))))).toEqual(f)
    expect(isFiltered({ ...EMPTY_FILTER, from: '16980' })).toBe(true)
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

  it('filters by keyword, level, work, posted, pay and the toggles, each count with the others kept', () => {
    const now = +new Date('2026-12-21T00:00:00Z')
    const jobs = [
      job({ title: 'Senior Nurse', company: 'Norton', level: 'senior', work: 'onsite', at: '2026-12-19T00:00:00Z', payTop: 95000, payLow: 80000, reloc: true }),
      job({ title: 'Nurse Manager', company: 'Baptist', level: 'senior', work: 'hybrid', at: '2026-12-01T00:00:00Z', payTop: 120000, member: true }),
      job({ title: 'Staff Accountant', company: 'Humana', level: 'mid', work: 'remote', at: '2026-10-01T00:00:00Z', pinned: true }),
      job({ title: 'Data Analyst', company: 'GE Appliances', level: 'entry', work: 'onsite', at: '2026-12-20T00:00:00Z', payTop: 62000 }),
    ]
    const ids = (f: Partial<typeof EMPTY_FILTER>) => filterRegionJobs(jobs, f, now).map((j) => j.title)
    expect(ids({ q: 'nurse' })).toEqual(['Senior Nurse', 'Nurse Manager'])
    expect(ids({ q: 'humana accountant' })).toEqual(['Staff Accountant'])
    expect(ids({ level: 'senior' })).toHaveLength(2)
    expect(ids({ work: 'remote' })).toEqual(['Staff Accountant'])
    expect(ids({ posted: '7' })).toEqual(['Senior Nurse', 'Data Analyst'])
    expect(ids({ posted: '30' })).toHaveLength(3)
    expect(ids({ minPay: 80000 })).toEqual(['Senior Nurse', 'Nurse Manager'])
    expect(ids({ paid: true })).toHaveLength(3)
    expect(ids({ reloc: true })).toEqual(['Senior Nurse'])
    expect(ids({ member: true })).toEqual(['Nurse Manager'])
    expect(ids({ featured: true })).toEqual(['Staff Accountant'])
    const f = boardFacets(jobs, { q: 'nurse' }, now)
    expect(f.levels).toEqual({ entry: 0, mid: 0, senior: 2, exec: 0 })
    expect(f.work).toEqual({ onsite: 1, hybrid: 1, remote: 0 })
    expect(f.posted).toEqual({ any: 2, '30': 2, '7': 1 })
    expect(f.minPay).toEqual({ 40000: 2, 60000: 2, 80000: 2, 100000: 1 })
    expect(f.toggles).toEqual({ paid: 2, reloc: 1, member: 1, featured: 0 })
    // A dimension's own counts ignore its own choice: with Senior picked, Mid still shows what clicking it gives.
    expect(boardFacets(jobs, { level: 'senior' }, now).levels.mid).toBe(1)
  })

  it('reads level, work arrangement and yearly pay', () => {
    expect(boardLevelOf('SENIOR_IC')).toBe('senior')
    expect(boardLevelOf('VP')).toBe('exec')
    expect(boardLevelOf('ENTRY_IC')).toBe('entry')
    // Two to five years' experience ("Data Engineer II", "Electrical Engineer") is in the first bucket, entry and early career.
    expect(boardLevelOf('EARLY_IC')).toBe('entry')
    expect(boardLevelOf('MID_IC')).toBe('mid')
    expect(BOARD_LEVELS.find((l) => l.key === 'entry')!.label).toBe('Entry and early career')
    expect(activeChips({ ...EMPTY_FILTER, level: 'entry' }, { counties: [], industries: [] }).map((c) => c.label)).toEqual(['Entry and early career'])
    expect(activeChips({ ...EMPTY_FILTER, level: 'senior' }, { counties: [], industries: [] }).map((c) => c.label)).toEqual(['Senior level'])
    expect(boardLevelOf('INTERN')).toBe('entry')
    expect(boardLevelOf(null)).toBeNull()
    expect(boardWorkOf('remote', 'Analyst', null)).toBe('remote')
    expect(boardWorkOf(null, 'Analyst (Hybrid)', null)).toBe('hybrid')
    expect(boardWorkOf(null, 'Analyst', 'Remote - US')).toBe('remote')
    expect(boardWorkOf(null, 'Analyst', 'Louisville, KY')).toBe('onsite')
    expect(annualPay(25, 'hour')).toBe(52000)
    expect(annualPay(5000, 'month')).toBe(60000)
    expect(annualPay(22, null)).toBe(45760)
    expect(annualPay(90000, 'year')).toBe(90000)
    expect(annualPay(null, 'year')).toBeNull()
  })

  it('shows active filters as removable chips', () => {
    const f = parseBoardFilter(lou, { q: 'nurse', county: '21111', paid: '1', minpay: '60000' })
    const chips = activeChips(f, lou)
    expect(chips.map((c) => c.label)).toEqual(['“nurse”', 'Jefferson County', '$60k+ a year', 'Pay stated'])
    expect(boardQuery({ ...f, ...chips[1].without })).toBe('?q=nurse&minpay=60000&paid=1')
  })

  it('saves a search without its page, sort, posted window or pay comparison, and reads old keyword alerts', () => {
    const f = parseBoardFilter(lou, { q: 'nurse', industry: 'healthcare', posted: '7', sort: 'fit', page: '3', from: '16980', paid: '1' })
    const saved = savedSearchQuery(f)
    expect(saved).toBe('q=nurse&industry=healthcare&paid=1')
    expect(isSavedSearch(saved)).toBe(true)
    expect(isSavedSearch('nurse')).toBe(false)
    expect(isSavedSearch('')).toBe(false)
    expect(alertFilter(lou, { searchQ: saved, industry: 'healthcare' })).toEqual({ ...EMPTY_FILTER, q: 'nurse', industry: 'healthcare', paid: true })
    expect(alertFilter(lou, { searchQ: 'accountant', industry: 'technology' })).toEqual({ ...EMPTY_FILTER, q: 'accountant', industry: 'technology' })
    expect(savedSearchLabel(alertFilter(lou, { searchQ: saved, industry: '' }), lou)).toBe('nurse · Healthcare · Pay stated')
    expect(savedSearchLabel(EMPTY_FILTER, lou)).toBe('All new jobs')
  })

  it('compares pay with where the visitor lives', () => {
    const toHome = (n: number) => Math.round((n * 105) / 90 / 100) * 100
    expect(payCompareLabel(60000, 75000, toHome, 'Chicago')).toBe('Like $70k–$88k in Chicago')
    expect(payCompareLabel(null, 75000, toHome, 'Chicago')).toBe('Like $88k in Chicago')
    expect(payCompareLabel(null, null, toHome, 'Chicago')).toBeNull()
    expect(payCompareLabel(60000, 75000, () => null, 'Chicago')).toBeNull()
    expect(metroTownName('Chicago-Naperville-Elgin, IL-IN-WI')).toBe('Chicago')
  })

  it('sorts by fit, strongest first, keeping the board order within a bucket', () => {
    const fits = { a: 'good', b: 'strong', c: 'stretch', d: 'strong' } as const
    expect(sortByFit(['a', 'b', 'c', 'd'], (k) => fits[k as keyof typeof fits]).map((r) => r.job)).toEqual(['b', 'd', 'a', 'c'])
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
    expect(relocationIntentFrom(fields({ relocIntent: 'yes', relocTiming: '3_6', relocHousehold: 'partner_job' }), 'louisville-ky', 'board', at)).toEqual({ region: 'louisville-ky', intent: 'yes', timing: '3_6', household: 'partner_job', livedBefore: null, source: 'board', at: at.toISOString() })
    expect(relocationIntentFrom(fields({ relocIntent: 'no', relocTiming: '3_6' }), 'louisville-ky', 'campaign', at)?.timing).toBeNull()
    expect(relocationIntentFrom(fields({ relocIntent: 'yes', relocLivedBefore: 'yes' }), 'louisville-ky', 'board', at)?.livedBefore).toBe('yes')
    expect(relocationIntentFrom(fields({ relocIntent: 'no', relocLivedBefore: 'yes' }), 'louisville-ky', 'board', at)?.livedBefore).toBeNull()
    expect(relocationIntentFrom(fields({ relocIntent: 'maybe', relocTiming: 'soon' }), 'louisville-ky', 'board', at)?.timing).toBeNull()
    const saved = relocationIntentFrom(fields({ relocIntent: 'maybe', relocHousehold: 'family', relocLivedBefore: 'no' }), 'louisville-ky', 'board', at)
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

describe('board fixes (2026-12-21)', () => {
  const job = (i: number, o: Partial<RegionJob> = {}): RegionJob => ({ id: `j${i}`, title: 'Analyst', company: 'Acme', city: 'Louisville', state: 'KY', county: '21111', industry: 'healthcare', intern: false, ai: false, at: '2026-12-01T00:00:00Z', pay: null, ...o })

  it('reaches every page: first, last and the pages around the current one', () => {
    expect(pagerPages(1, 1)).toEqual([1])
    expect(pagerPages(1, 111)).toEqual([1, 2, 3, null, 111])
    expect(pagerPages(50, 111)).toEqual([1, null, 48, 49, 50, 51, 52, null, 111])
    expect(pagerPages(111, 111)).toEqual([1, null, 109, 110, 111])
    const rows = Array.from({ length: 2771 }, (_, i) => i)
    const { pages } = boardPage(rows, 1, 25)
    expect(pages).toBe(111)
    expect(boardPage(rows, 111, 25).rows).toEqual([2750, 2751, 2752, 2753, 2754, 2755, 2756, 2757, 2758, 2759, 2760, 2761, 2762, 2763, 2764, 2765, 2766, 2767, 2768, 2769, 2770])
  })

  it('offers an industry and the Internships kind only with enough jobs in the region', () => {
    const jobs = [
      ...Array.from({ length: BOARD_MIN_CHOICE }, (_, i) => job(i)),
      ...Array.from({ length: 3 }, (_, i) => job(100 + i, { industry: 'education' })),
      ...Array.from({ length: 4 }, (_, i) => job(200 + i, { industry: null })),
      ...Array.from({ length: 5 }, (_, i) => job(300 + i, { intern: true })),
    ]
    const c = boardChoices(jobs, lou, EMPTY_FILTER)
    expect(c.industries.map((i) => i.slug)).toEqual(['healthcare'])
    expect(c.internships).toBe(false)
    expect(c.unclassified).toBe(4)
    // The chosen one always stays, so a visitor can see and remove it.
    expect(boardChoices(jobs, lou, { industry: 'education', kind: 'internships' })).toMatchObject({ internships: true })
    expect(boardChoices(jobs, lou, { industry: 'education', kind: 'all' }).industries.map((i) => i.slug)).toEqual(['healthcare', 'education'])
    expect(industryNote(4)).toBe('4 jobs are not classified by industry yet; they show under All industries. Industries with fewer than 25 jobs are not listed.')
  })

  it('counts the jobs that state pay beside the pay filter, whatever minimum is chosen', () => {
    const jobs = [job(1, { payTop: 90_000 }), job(2, { payTop: 50_000 }), job(3)]
    expect(boardFacets(jobs, EMPTY_FILTER).payStated).toBe(2)
    expect(boardFacets(jobs, { ...EMPTY_FILTER, minPay: 80_000 }).payStated).toBe(2)
    expect(boardFacets(jobs, { ...EMPTY_FILTER, county: '18019' }).payStated).toBe(0)
  })

  it('classifies a job with no industry from its employer, then its occupation', () => {
    expect(regionIndustryOf(lou, null, { company: 'Healthcare & Hospital Systems' })).toBe('healthcare')
    expect(regionIndustryOf(lou, 'industrial', { company: 'Healthcare & Hospital Systems' })).toBe('manufacturing')
    expect(regionIndustryOf(lou, null, { company: null, soc: '25-2031' })).toBe('education')
    expect(regionIndustryOf(lou, null, { soc: '13-2011' })).toBeNull()
    expect(regionIndustryOf(lou, 'Consumer Packaged Goods')).toBe('food-beverage')
    expect(industryFromSoc('29-1141')).toBe('Healthcare & Hospital Systems')
    expect(industryFromSoc('11-1021')).toBeNull()
  })
})
