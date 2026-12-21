import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { noticeSector, sectorFromCompanyIndustry, sectorFromIndustryText } from '@/lib/warn/industry-sector'
import {
  DEFAULT_LAYOFF_MIN, boardNoteText, eventLine, industryTodos, isTodo, landingSlug, matchOccupations, parseLandingSlug, readLayoffMin, readTrackedIndustries,
  regionSectors, socialPostText, suggestIndustries, trendText, weekIndex, type IndustryEvent, type IndustryLayoffsFigure, type RegionIndustries,
} from '@/lib/workforce/industries'
import { buildWeeklyEmail, pickDecision, type IndustryWeek } from '@/lib/workforce/weekly-email'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('a notice’s sector', () => {
  it('reads the NAICS code a filing publishes, in the shapes states write it', () => {
    expect(sectorFromIndustryText('54 Professional Scientific and Technical Services')).toBe('54')
    expect(sectorFromIndustryText('54 - Professional, Scientific, and Technical Services')).toBe('54')
    expect(sectorFromIndustryText('31-33 Manufacturing')).toBe('31-33')
    expect(sectorFromIndustryText('32 Chemical Manufacturing')).toBe('31-33')
    expect(sectorFromIndustryText('48 (NAICS 488510)')).toBe('48-49')
    expect(sectorFromIndustryText('56 - 2910: Remediation Services')).toBe('56')
    expect(sectorFromIndustryText('541330 Engineering Services')).toBe('54')
    expect(sectorFromIndustryText('Insurance carrier (NAICS 524126)')).toBe('52')
  })
  it('never guesses: text without a code, an unknown code or a list name that spans sectors stays unmapped', () => {
    for (const t of ['tech: Finance', 'tech: Healthcare', 'Research and Development in Nanotechnology', '2024 closure', '99 Unclassified', '', null]) expect(sectorFromIndustryText(t), String(t)).toBeNull()
    for (const c of ['Construction & Real Estate', 'Energy & Utilities', 'Education & EdTech', 'Agriculture & Food Production', 'Non-profit & Social Impact', 'Other', 'Made up', null]) expect(sectorFromCompanyIndustry(c), String(c)).toBeNull()
  })
  it('uses the filing first, then the employer’s industry, else nothing', () => {
    expect(noticeSector({ industry: '62 Health Care', companyIndustry: 'Insurance' })).toEqual({ sector: '62', source: 'filing' })
    expect(noticeSector({ industry: 'tech: Finance', companyIndustry: 'Insurance' })).toEqual({ sector: '52', source: 'company' })
    expect(noticeSector({ industry: null, companyIndustry: 'Transportation & Logistics' })).toEqual({ sector: '48-49', source: 'company' })
    expect(noticeSector({ industry: 'tech: Other', companyIndustry: 'Construction & Real Estate' })).toBeNull()
    expect(noticeSector({ industry: null, companyIndustry: null })).toBeNull()
  })
})

describe('the region’s industries', () => {
  const fig: RegionIndustries = {
    builtAt: '2026-12-21', cbsa: '31140', name: 'Louisville/Jefferson County, KY-IN', period: '2025 annual', source: 'QCEW', counties: 12,
    sectors: regionSectors(new Map([['48-49', 60_000], ['62', 100_000], ['52', 34_000], ['21', 300], ['72', 56_000]]), new Map([['48-49', 6_000_000], ['62', 20_000_000], ['52', 6_000_000], ['21', 600_000], ['72', 14_000_000]])),
  }
  it('works out shares and location quotients, largest first', () => {
    expect(fig.sectors[0].code).toBe('62')
    const t = fig.sectors.find((s) => s.code === '48-49')!
    expect(t.lq).toBe(1.86)
  })
  it('suggests big and concentrated industries, with the reason, and never a tiny one', () => {
    const s = suggestIndustries(fig)
    expect(s[0].code).toBe('48-49')
    expect(s[0].reason).toBe('1.9× the US share of jobs · 60,000 jobs')
    expect(s.find((x) => x.code === '62')?.reason).toMatch(/% of the region’s private-sector jobs/)
    expect(s.some((x) => x.code === '21')).toBe(false)
  })
  it('reads stored picks defensively: sector codes only, each once, at most six', () => {
    expect(readTrackedIndustries({ trackedIndustries: ['52', '52', 'x', '62', 7] })).toEqual(['52', '62'])
    expect(readTrackedIndustries({ trackedIndustries: ['11', '21', '22', '23', '31-33', '42', '44-45'] })).toHaveLength(6)
    expect(readTrackedIndustries({})).toEqual([])
  })
})

describe('the occupation match', () => {
  const open = { '13-1031': 22, '41-3021': 14, '15-1252': 31, '29-1141': 500 }
  it('counts the region’s open jobs in the industry’s main occupations, most openings first', () => {
    const m = matchOccupations('52', open)
    expect(m.roles.map((r) => r.soc)).toEqual(['15-1252', '13-1031', '41-3021'])
    expect(m.open).toBe(67)
    // Nurses are not a main occupation of finance and insurance.
    expect(m.roles.some((r) => r.soc === '29-1141')).toBe(false)
  })
  it('matches nothing for an industry without a staffing pattern or a region without openings', () => {
    expect(matchOccupations('99', open)).toEqual({ open: 0, roles: [] })
    expect(matchOccupations('52', {})).toEqual({ open: 0, roles: [] })
  })
  it('writes the line the brief asks for', () => {
    const e: IndustryEvent = { id: 'n1', employer: 'Acme Mutual', public: true, workers: 400, date: '2026-12-18', state: 'OH', city: 'Columbus', cbsa: '18140', sector: '52', boardId: null }
    expect(eventLine(e, matchOccupations('52', open), 'Louisville')).toBe('Acme Mutual cut 400 in Columbus, OH. 67 open Louisville jobs fit software developers, claims adjusters and insurance sales agents roles.')
  })
})

describe('the kit', () => {
  const e: IndustryEvent = { id: 'n1', employer: 'Acme Mutual', public: false, workers: 400, date: '2026-12-18', state: 'OH', city: 'Columbus', cbsa: '18140', sector: '52', boardId: null }
  const m = matchOccupations('52', { '13-1031': 22 })
  it('gives the landing page an address with the industry and city, never the employer', () => {
    const slug = landingSlug('52', 'Columbus', 'OH')
    expect(slug).toBe('finance-insurance-in-columbus-oh')
    expect(parseLandingSlug(slug!)).toEqual({ sector: '52', citySlug: 'columbus', state: 'OH' })
    expect(parseLandingSlug('acme-mutual-in-columbus-oh')).toBeNull()
    expect(landingSlug('52', 'Winston-Salem', 'NC')).toBe('finance-insurance-in-winston-salem-nc')
  })
  it('does not name an employer whose layoff is not public, and the social post never names one', () => {
    const note = boardNoteText({ e, m, orgName: 'One Louisville', region: 'Louisville', boardName: 'Central Ohio', url: 'https://x', boardPageUrl: null })
    expect(note).not.toContain('Acme')
    expect(note).toContain('Would it be possible to share them with your rapid response team?')
    expect(socialPostText({ e: { ...e, public: true }, m, region: 'Louisville', url: 'https://x' })).not.toContain('Acme')
  })
})

describe('to-dos', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  const ev = (id: string, workers: number, date: string, sector: IndustryEvent['sector'] = '52'): IndustryEvent => ({ id, employer: id, public: true, workers, date, state: 'OH', city: 'Columbus', cbsa: null, sector, boardId: null })
  it('is a layoff in a tracked industry at or above the size, in the last 14 days, not marked done', () => {
    expect(isTodo(ev('a', 100, '2026-12-15'), ['52'], 100, [], now)).toBe(true)
    expect(isTodo(ev('a', 99, '2026-12-15'), ['52'], 100, [], now)).toBe(false)
    expect(isTodo(ev('a', 500, '2026-12-01'), ['52'], 100, [], now)).toBe(false)
    expect(isTodo(ev('a', 500, '2026-12-15', '62'), ['52'], 100, [], now)).toBe(false)
    expect(isTodo(ev('a', 500, '2026-12-15'), ['52'], 100, ['a'], now)).toBe(false)
  })
  it('defaults to 100 workers and lists each layoff once, largest first', () => {
    expect(readLayoffMin({})).toBe(DEFAULT_LAYOFF_MIN)
    expect(readLayoffMin({ industryLayoffMin: 250 })).toBe(250)
    expect(readLayoffMin({ industryLayoffMin: -3 })).toBe(100)
    const big = ev('big', 400, '2026-12-19')
    const fig = { builtAt: '', mapped90: 0, unmapped90: 0, sectors: { '52': { code: '52', workers30: 0, notices30: 0, workers90: 0, notices90: 0, workersPrev90: 0, weeks: [], byState: [], byCity: [], largest: [big], recent: [ev('small', 120, '2026-12-20'), big, ev('tiny', 30, '2026-12-20')] } } } as IndustryLayoffsFigure
    expect(industryTodos(fig, ['52'], 100, [], now).map((e) => e.id)).toEqual(['big', 'small'])
  })
  it('states the trend and places a date in its week', () => {
    expect(trendText({ workers90: 140, workersPrev90: 100 })).toBe('up 40% on the 90 days before')
    expect(trendText({ workers90: 105, workersPrev90: 100 })).toBe('about the same as the 90 days before')
    expect(weekIndex(new Date('2026-12-20T00:00:00Z'), now)).toBe(12)
    expect(weekIndex(new Date('2026-08-01T00:00:00Z'), now)).toBe(-1)
  })
})

describe('the Monday email', () => {
  const i: IndustryWeek = { eventId: 'n1', employer: 'Acme Mutual', workers: 400, place: 'Columbus, OH', industry: 'finance and insurance', matchedOpenJobs: 63 }
  it('makes a tracked industry’s layoff the one decision when its workers fit open jobs', () => {
    const d = pickDecision([], null, i)
    expect(d.kind).toBe('industry_layoff')
    expect(d.path).toBe('/hub/industries?event=n1')
    expect(d.text).toContain('63 of your open jobs fit')
  })
  it('is not a quiet week when the only news is a tracked industry’s layoff', () => {
    const email = buildWeeklyEmail('One Louisville', [], null, i)
    expect(email.quiet).toBe(false)
    expect(email.subject).toBe('One Louisville this week: a finance and insurance layoff in Columbus, OH')
    expect(buildWeeklyEmail('One Louisville', [], null, null).quiet).toBe(true)
  })
})

describe('the landing page', () => {
  const src = read('src/app/hiring/[slug]/[page]/page.tsx')
  it('makes one registration ask: the frame’s box, nothing of its own', () => {
    expect(src).toContain('<SeoPage')
    for (const ask of ['<NextStepBox', '<OrgCandidateBand', '<ActionBand', '<PullCtaTop', '<PullTop', 'MARKET_REALITY_START_HREF', 'Get my plan']) expect(src, ask).not.toContain(ask)
  })
  it('fires industry_landing_viewed with the industry and city', () => {
    expect(src).toContain('<IndustryLandingViewed')
    expect(read('src/components/workforce/IndustryLandingViewed.tsx')).toContain("posthog.capture('industry_landing_viewed', { institutionId, orgSlug, industry, city, state })")
  })
})
