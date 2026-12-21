import { describe, expect, it } from 'vitest'
import {
  clickTable, pageHash, partnerBenefitsOn, recruitLayoffsOn, partnerBenefitsPreview, partnerBoxFor, partnerForPair, partnerPairs, readPartnerPackage, sectorRoles, topRoles,
  type PartnerBenefitsFigure, type PartnerEntry,
} from '@/lib/regions/partner-benefits'
import { buildPartnerReport, editionMonth } from '@/lib/regions/partner-report'
import type { RegionJob } from '@/lib/regions/region-board'

const title = (soc: string) => `role ${soc}`
const entry = (over: Partial<PartnerEntry> = {}): PartnerEntry => ({
  orgId: 'o1', orgName: 'Partner One', regionSlug: 'louisville-ky', regionName: 'Greater Louisville', homeCbsa: '31140', total: 900,
  top: [{ soc: '29-1141', title: 'Nurses', open: 50 }, { soc: '13-2011', title: 'Accountants', open: 20 }],
  bySector: { '52': [{ soc: '13-2011', title: 'Accountants', open: 20 }, { soc: '13-1031', title: 'Claims adjusters', open: 9 }] },
  markets: ['19100', '34980'], ...over,
})
const fig = (partners: PartnerEntry[]): PartnerBenefitsFigure => ({
  builtAt: '2026-12-21T00:00:00Z', partners,
  markets: { '19100': { name: 'Dallas-Fort Worth-Arlington, TX', short: 'Dallas', states: ['TX'] }, '34980': { name: 'Nashville', short: 'Nashville', states: ['TN'] } },
  stateSector: { TX: '52' }, companies: { acme: { cbsa: '19100', sector: null } }, pairs: [],
})

describe('who gets the partner benefits', () => {
  const base = { plan: 'PAID', isDemo: false, orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: { partnerPackage: 'complete' } }
  it('needs a real, paid economic development organization on the Complete package', () => {
    expect(partnerBenefitsOn(base)).toBe(true)
    expect(partnerBenefitsOn({ ...base, isDemo: true })).toBe(false)
    expect(partnerBenefitsOn({ ...base, plan: 'FREE' })).toBe(false)
    expect(partnerBenefitsOn({ ...base, orgType: 'CHAMBER' })).toBe(true)
    expect(partnerBenefitsOn({ ...base, orgType: 'COLLEGE' })).toBe(false)
    expect(partnerBenefitsOn({ ...base, orgType: 'WORKFORCE_BOARD' })).toBe(false)
    expect(partnerBenefitsOn({ ...base, enabledFeatures: { partnerPackage: 'essentials' } })).toBe(false)
    expect(partnerBenefitsOn({ ...base, enabledFeatures: {} })).toBe(false)
  })
  it('the layoff-page box needs a real, paid chamber or economic development organization on either package', () => {
    expect(recruitLayoffsOn(base)).toBe(true)
    expect(recruitLayoffsOn({ ...base, enabledFeatures: { partnerPackage: 'essentials' } })).toBe(true)
    expect(recruitLayoffsOn({ ...base, enabledFeatures: {} })).toBe(true)
    expect(recruitLayoffsOn({ ...base, orgType: 'CHAMBER' })).toBe(true)
    expect(recruitLayoffsOn({ ...base, isDemo: true })).toBe(false)
    expect(recruitLayoffsOn({ ...base, plan: 'FREE' })).toBe(false)
    expect(recruitLayoffsOn({ ...base, orgType: 'WORKFORCE_BOARD' })).toBe(false)
  })
  it('a demo only ever previews', () => {
    expect(partnerBenefitsPreview({ ...base, isDemo: true })).toBe(true)
    expect(partnerBenefitsPreview(base)).toBe(false)
    expect(readPartnerPackage({ partnerPackage: 'gold' })).toBeNull()
  })
})

describe('roles', () => {
  it('top roles put white-collar first and skip thin occupations', () => {
    const r = topRoles({ '53-7062': 90, '29-1141': 40, '13-2011': 12, '15-1252': 2 }, title)
    expect(r.map((x) => x.soc)).toEqual(['29-1141', '13-2011', '53-7062'])
  })
  it('sector roles add O*NET-similar occupations and need two with openings', () => {
    const r = sectorRoles([{ soc: '13-1031' }, { soc: '43-4051' }], { '13-1031': [{ soc: '13-2011' }] }, { '13-1031': 5, '13-2011': 30, '43-4051': 1 }, title)
    expect(r.map((x) => x.soc)).toEqual(['13-2011', '13-1031'])
    expect(sectorRoles([{ soc: '13-1031' }], {}, { '13-1031': 5 }, title)).toEqual([])
  })
})

describe('which page shows which partner', () => {
  it('a state page in a market shows the partner, matched to the state’s layoff industry', () => {
    const box = partnerBoxFor(fig([entry()]), { kind: 'state', state: 'TX', path: '/layoffs/texas' }, () => 'Finance & insurance')
    expect(box).toMatchObject({ market: '19100', marketName: 'Dallas', matched: true, href: '/jobs/region/louisville-ky?from=19100' })
    expect(box?.roles[0].title).toBe('Accountants')
  })
  it('an employer page with no sector falls back to the top roles; other pages show nothing', () => {
    const f = fig([entry()])
    expect(partnerBoxFor(f, { kind: 'company', slug: 'acme', path: '/layoffs/company/acme' }, () => null)).toMatchObject({ matched: false })
    expect(partnerBoxFor(f, { kind: 'company', slug: 'other', path: '/layoffs/company/other' }, () => null)).toBeNull()
    expect(partnerBoxFor(f, { kind: 'state', state: 'OH', path: '/layoffs/ohio' }, () => null)).toBeNull()
    expect(partnerBoxFor(null, { kind: 'state', state: 'TX', path: '/layoffs/texas' }, () => null)).toBeNull()
  })
  it('several partners in one market: one per page, the same every time, shared across pages', () => {
    const f = fig([entry(), entry({ orgId: 'o2', orgName: 'Partner Two' })])
    const pick = (p: string) => partnerBoxFor(f, { kind: 'state', state: 'TX', path: p }, () => null)?.orgId
    expect(pick('/layoffs/texas')).toBe(pick('/layoffs/texas'))
    const seen = new Set(['/a', '/b', '/c', '/d', '/e', '/f', '/g', '/h'].map((p) => partnerBoxFor(f, { kind: 'company', slug: 'acme', path: p }, () => null)?.orgId))
    expect(seen.size).toBe(2)
    expect(pageHash('x')).toBe(pageHash('x'))
  })
  it('comparison pages credit the partner whose region is A and who recruits from B', () => {
    const f = fig([entry()])
    expect(partnerForPair(f, '31140', '19100', '/p')?.orgId).toBe('o1')
    expect(partnerForPair(f, '31140', '16980', '/p')).toBeNull()
  })
  it('an Essentials partner gets the layoff-page box but no comparison credit or new pairs', () => {
    const f = fig([entry({ complete: false })])
    expect(partnerBoxFor(f, { kind: 'state', state: 'TX', path: '/layoffs/texas' }, () => null)?.orgId).toBe('o1')
    expect(partnerForPair(f, '31140', '19100', '/p')).toBeNull()
    expect(partnerPairs([], [entry({ complete: false })])).toEqual([])
    expect(partnerPairs([], [entry({ complete: true })]).length).toBe(2)
  })
  it('a published pair is never dropped', () => {
    expect(partnerPairs([['31140', '12060']], [entry()])).toEqual([['31140', '12060'], ['31140', '19100'], ['31140', '34980']])
    expect(partnerPairs([['31140', '12060']], [])).toEqual([['31140', '12060']])
  })
})

describe('clicks', () => {
  it('sums the two kinds by market and month', () => {
    const t = clickTable([{ month: '2026-12', market: '19100', event: 'partner_hiring_box_clicked', n: 3 }, { month: '2026-12', market: '19100', event: 'comparison_partner_link_clicked', n: 2 }], () => 'Dallas')
    expect(t).toEqual([{ market: '19100', name: 'Dallas', byMonth: { '2026-12': { box: 3, compare: 2 } } }])
  })
})

describe('the monthly report', () => {
  const job = (soc: string | undefined, over: Partial<RegionJob> = {}): RegionJob => ({
    id: Math.random().toString(36), title: 'x', company: 'Acme', city: 'Louisville', state: 'KY', county: '21111', industry: null, intern: false, ai: false,
    at: '2026-12-01', pay: null, level: 'entry', ...(soc ? { soc } : {}), ...over,
  })
  const report = buildPartnerReport({
    orgName: 'Partner One', logoUrl: 'http://insecure.example/logo.png', regionName: 'Greater Louisville', regionSlug: 'louisville-ky', counties: ['Jefferson County, KY'],
    month: '2026-11', builtAt: new Date('2026-12-01T09:00:00Z'), prevWhiteCollar: 2, notices: [{ employer: 'Acme', workers: 120, date: '2026-11-05', place: 'Louisville, KY' }],
    jobs: [job('13-2011'), job('29-1141', { level: 'senior' }), job('53-7062'), job(undefined), job('15-1252', { intern: true })],
    region: null, markets: [], statsBuiltAt: null, title,
  })
  it('counts white-collar (SOC 11-29, every level) apart from all occupations, unplaced jobs and internships', () => {
    const v = Object.fromEntries(report.headline.map((f) => [f.label, f.value]))
    expect(v['White-collar open jobs (Census major groups 1 and 2, every level)']).toBe('2')
    expect(v['All occupations, open jobs (secondary frame)']).toBe('4')
    expect(v['Jobs not yet placed in an occupation (left out of white-collar)']).toBe('1')
    expect(v['Internships (counted apart)']).toBe('1')
    expect(report.headlineLine).toContain('about the same as a month ago')
  })
  it('every figure and table names its source, and only an https logo is kept', () => {
    for (const f of [...report.headline, ...report.layoffs]) expect(f.source.length).toBeGreaterThan(10)
    for (const t of report.tables) expect(t.source.length).toBeGreaterThan(10)
    expect(report.logoUrl).toBeNull()
    expect(report.layoffs[0].value).toBe('1 (120 workers named)')
  })
  it('the edition is the month just ended', () => {
    expect(editionMonth(new Date('2027-01-02T00:00:00Z'))).toBe('2026-12')
  })
})
