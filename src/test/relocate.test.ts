import { describe, expect, it } from 'vitest'
import placeCounty from '@/lib/workforce/data/place-county.json'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { costLabel, moneyLabel, moneyOf, moneyScore, percentileScores, rankPlaces, similarMetros, sizeLabel, type RelocateArea } from '@/lib/relocate/score'
import { countyOfProgram, pickAcrossPlaces, pickByTitle, summarizeAnyPlace, summarizePlaceMatch } from '@/lib/relocate/match'
import { matchResumeToJob } from '@/lib/tools/resume-job-match'

const area = (slug: string, over: Partial<RelocateArea> = {}): RelocateArea => ({
  slug, areaName: 'Test metro area', areaKind: 'metro', population: 500_000, populationChangePct: 1, openings: 1000, flexShare: 0.2,
  topJobs: [], topIndustries: [], payMed: 80_000, rpp: 95, costBasis: 'metro', home: 250_000, rent: 1200, wcUnemp: 3, similar: [], board: null, placeHref: null,
  ...over,
})

describe('the program list', () => {
  it('has unique slugs and only places we can put on the map', () => {
    const slugs = RELOCATE_PROGRAMS.map((p) => p.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const p of RELOCATE_PROGRAMS) {
      expect(countyOfProgram(p, placeCounty as Record<string, string>), p.slug).toMatch(/^\d{5}$/)
      expect(p.slug).toMatch(/^[a-z0-9-]+$/)
      expect(p.url).toMatch(/^https:\/\//)
      expect(p.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
  it('lists no closed program', () => {
    // Closed programs are left off the list; their slugs would 404 if they came back by mistake.
    for (const s of ['the-shoals-al', 'johnson-city-tn', 'ruston-la']) expect(RELOCATE_PROGRAMS.some((p) => p.slug === s)).toBe(false)
    // Buffalo's $5,000 Move to Buffalo grant closed; Buffalo is listed for Be in Buffalo, which pays nothing.
    expect(RELOCATE_PROGRAMS.find((p) => p.slug === 'buffalo-ny')?.cash ?? null).toBeNull()
  })
  it('has no duplicate slugs', () => {
    expect(new Set(RELOCATE_PROGRAMS.map((p) => p.slug)).size).toBe(RELOCATE_PROGRAMS.length)
  })
})

describe('scoring', () => {
  it('ranks percentiles best-first and keeps unknowns unknown', () => {
    expect(percentileScores([10, 20, 30])).toEqual([0, 50, 100])
    expect(percentileScores([10, 20, 30], true)).toEqual([100, 50, 0])
    expect(percentileScores([10, null, 30])).toEqual([0, null, 100])
  })
  it('counts perks-only packages at half their value', () => {
    expect(moneyOf({ cash: 5000, value: 9000 })).toBe(5000)
    expect(moneyOf({ cash: null, value: 8000 })).toBe(4000)
    expect(moneyOf({ cash: null, value: null })).toBe(0)
    expect(moneyLabel({ cash: null, value: 7500 })).toBe('$7,500 in perks')
  })
  it('ranks every program, with a missing area scoring the middle on its unknown parts', () => {
    const programs = RELOCATE_PROGRAMS.slice(0, 3)
    const ranked = rankPlaces({ builtAt: '2026-12-01T00:00:00Z', areas: [area(programs[0].slug, { rpp: 80, openings: 5000 }), area(programs[1].slug, { rpp: 120, openings: 10 })] }, programs)
    expect(ranked).toHaveLength(3)
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3])
    const missing = ranked.find((r) => r.program.slug === programs[2].slug)!
    expect(missing.parts.find((p) => p.key === 'cost')).toMatchObject({ known: false, score: 50 })
    for (const r of ranked) expect(r.score).toBeGreaterThanOrEqual(0)
  })
  it('puts money on a fixed scale: any money beats none, $15,000 tops it out', () => {
    expect(moneyScore(0)).toBe(0)
    expect(moneyScore(1000)).toBe(44)
    expect(moneyScore(15_000)).toBe(100)
    expect(moneyScore(25_000)).toBe(100)
    expect(moneyLabel({ cash: null, value: null })).toBe('Recruiting newcomers')
  })
  it('ranks a paying place above a recruiting-only one when the rest is equal', () => {
    const pay = { ...RELOCATE_PROGRAMS[0], slug: 'pay', cash: 5000, value: null, status: 'open' as const }
    const talent = { ...RELOCATE_PROGRAMS[0], slug: 'talent', cash: null, value: null, status: 'active' as const }
    const ranked = rankPlaces({ builtAt: '2026-12-01T00:00:00Z', areas: [area('pay'), area('talent')] }, [talent, pay])
    expect(ranked.map((r) => r.program.slug)).toEqual(['pay', 'talent'])
  })
  it('lists places that recruit without cash, such as Louisville', () => {
    expect(RELOCATE_PROGRAMS.find((p) => p.slug === 'louisville-ky')).toMatchObject({ cash: null, value: null, status: 'active' })
  })
  it('works with no snapshot at all', () => {
    expect(rankPlaces(null)).toHaveLength(RELOCATE_PROGRAMS.length)
  })
  it('labels size and cost in words', () => {
    expect(sizeLabel({ areaKind: 'metro', population: 2_000_000 })).toBe('Large metro')
    expect(sizeLabel({ areaKind: 'county', population: 20_000 })).toBe('Small town or rural county')
    expect(costLabel(88.4)).toBe('12% below US')
    expect(costLabel(null)).toBe('Not known')
  })
  it('finds the most similar metros, size first', () => {
    const all = [
      { cbsa: '1', name: 'Big', population: 5_000_000, rpp: 110, wcShare: 0.2, payMed: 100_000 },
      { cbsa: '2', name: 'Mid A', population: 600_000, rpp: 92, wcShare: 0.1, payMed: 70_000 },
      { cbsa: '3', name: 'Mid B', population: 700_000, rpp: 94, wcShare: 0.11, payMed: 72_000 },
      { cbsa: '4', name: 'Small', population: 60_000, rpp: 85, wcShare: 0.05, payMed: 55_000 },
    ]
    expect(similarMetros({ cbsa: '2', population: 600_000, rpp: 92, wcShare: 0.1, payMed: 70_000 }, all, 2)).toEqual(['Mid B', 'Small'])
  })
})

describe('the résumé check', () => {
  const resume = 'Senior data analyst. Built SQL and Python reporting in Tableau for finance teams; forecasting and budgeting; stakeholder presentations. '.repeat(4)
  it('compares a résumé only with openings whose titles it speaks to', () => {
    const jobs = [{ title: 'Registered Nurse - ICU' }, { title: 'Data Analyst' }, { title: 'Senior Financial Analyst' }, { title: 'Forklift Operator' }]
    expect(pickByTitle(resume, jobs, 5).map((j) => j.title)).toEqual(['Data Analyst', 'Senior Financial Analyst'])
  })
  it('sums up the closest matches and the gaps they share', () => {
    const posting = 'Data Analyst\nRequirements\nSQL, Python, Tableau and Snowflake. Experience with dbt and Looker.\n' + 'We build reporting for finance teams. '.repeat(10)
    const scored = [{ job: { id: 'a', title: 'Data Analyst', company: 'Acme', city: 'Tulsa' }, result: matchResumeToJob(resume, posting) }]
    const s = summarizePlaceMatch(120, scored)
    expect(s.looked).toBe(120)
    expect(s.matches[0]).toMatchObject({ jobId: 'a', company: 'Acme' })
    expect(s.gaps).toContain('snowflake')
  })
})

describe('the open-to-relocating check across the list', () => {
  it('takes at most a few openings from any one place, so a big metro does not crowd out small towns', () => {
    const jobs = [
      ...Array.from({ length: 10 }, (_, i) => ({ slug: 'big', id: `b${i}`, title: 'Data analyst' })),
      { slug: 'small', id: 's1', title: 'Data analyst' },
      { slug: 'other', id: 'o1', title: 'Registered nurse' },
    ]
    const picked = pickAcrossPlaces('I am a data analyst who works in SQL', jobs, 3, 30)
    expect(picked.filter((j) => j.slug === 'big')).toHaveLength(3)
    expect(picked.map((j) => j.id)).toContain('s1')
    expect(picked.map((j) => j.id)).not.toContain('o1')
  })
  it('ranks places by their best opening and keeps two openings a place', () => {
    const resume = 'Data analyst. SQL, Python, Tableau dashboards, Excel, statistics, reporting to leadership.'
    const job = (id: string) => ({ id, title: 'Data analyst', company: 'Acme', city: 'Town' })
    const scored = [
      { slug: 'a', job: job('a1'), result: matchResumeToJob(resume, 'Data analyst. Requires SQL, Python, Tableau, Excel and statistics.') },
      { slug: 'a', job: job('a2'), result: matchResumeToJob(resume, 'Data analyst. Requires SQL and Kubernetes, Terraform, Golang.') },
      { slug: 'a', job: job('a3'), result: matchResumeToJob(resume, 'Data analyst. Requires Kubernetes, Terraform, Golang, Rust.') },
      { slug: 'b', job: job('b1'), result: matchResumeToJob(resume, 'Data analyst. Requires Kubernetes, Terraform, Golang, Rust, Scala.') },
    ]
    const out = summarizeAnyPlace(100, scored)
    expect(out.looked).toBe(100)
    expect(out.places[0].slug).toBe('a')
    expect(out.places[0].matches).toHaveLength(2)
    expect(out.places[0].best).toBeGreaterThanOrEqual(out.places[1].best)
  })
})

describe('perks', () => {
  it('a paying program lists its perks, and closed programs stay on the list', () => {
    const tulsa = RELOCATE_PROGRAMS.find((p) => p.slug === 'tulsa-ok')!
    expect(tulsa.perks?.length).toBeGreaterThan(3)
    for (const p of RELOCATE_PROGRAMS) for (const k of p.perks ?? []) expect(k.length, p.slug).toBeLessThan(140)
    expect(RELOCATE_PROGRAMS.find((p) => p.slug === 'jasper-in')?.status).toBe('closed')
  })
})
