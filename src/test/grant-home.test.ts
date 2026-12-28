import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { KY_TALENT_GRANT, grantProgramFor, grantRegion } from '@/lib/workforce/grant-config'
import { buildGrantProgram, sampleGrantInput } from '@/lib/workforce/grant-program'
import { daysLeftText, grantDraftReport, grantHomePrimary, homeLayoutFor, nextGrantReport } from '@/lib/workforce/grant-home'
import { NO_SIGNALS, SIMPLE_VIEW_PROTECTED, navTabs, simpleViewHides, simpleViewOn, withSimpleView, type SimpleViewSignals } from '@/lib/workforce/simple-view'
import { WORKFORCE_SECTIONS, getWorkspace, tabVisible, type AccessToken, type TabVisibility } from '@/lib/higher-ed/workspaces'
import { portalFeaturesOf } from '@/lib/workforce/portal-features'
import { REGIONS } from '@/lib/regions/regions'
import { renderAnnualReportPdf } from '@/lib/workforce/annual-report-pdf'

const day = (s: string) => new Date(`${s}T12:00:00Z`)

describe('grant Home layout', () => {
  it('chooses the grant layout only when a grant program is configured', () => {
    const owner = REGIONS.find((r) => r.slug === KY_TALENT_GRANT.regionSlug)!.ownerSlug!
    expect(homeLayoutFor(grantProgramFor({ slug: owner, orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: {} }))).toBe('grant')
    expect(homeLayoutFor(grantProgramFor({ slug: 'any-org', orgType: 'ECONOMIC_DEVELOPMENT', enabledFeatures: { grantProgram: KY_TALENT_GRANT.key } }))).toBe('grant')
    expect(homeLayoutFor(grantProgramFor({ slug: 'someone-else', orgType: 'WORKFORCE_BOARD', enabledFeatures: {} }))).toBe('standard')
    expect(homeLayoutFor(grantProgramFor({ slug: 'someone-else', orgType: 'CHAMBER', enabledFeatures: {} }))).toBe('standard')
    expect(homeLayoutFor(null)).toBe('standard')
  })

  it('primary action: the top Needs-you item, else the state grant report', () => {
    const needs = [
      { key: 'help_them', title: '2 people asked for help', href: '/a', action: 'Help them' },
      { key: 'review_jobs', title: '3 jobs', href: '/b', action: 'Review jobs' },
    ]
    expect(grantHomePrimary(needs, '/r')).toEqual({ key: 'help_them', href: '/a', label: 'Help them' })
    expect(grantHomePrimary([], '/r')).toEqual({ key: 'open_grant_report', href: '/r', label: 'Open the state grant report' })
  })

  it('next state report: the first due today or later, with days left; the last after every due date', () => {
    const a = nextGrantReport(KY_TALENT_GRANT, day('2026-12-24'))
    expect(a.period.key).toBe('2027-08')
    expect(a.daysLeft).toBe(249)
    expect(daysLeftText(a)).toBe('249 days left')
    expect(nextGrantReport(KY_TALENT_GRANT, day('2027-08-30')).period.key).toBe('2027-08')
    expect(daysLeftText(nextGrantReport(KY_TALENT_GRANT, day('2027-08-30')))).toBe('Due today')
    expect(nextGrantReport(KY_TALENT_GRANT, day('2027-08-31')).period.key).toBe('2028-03')
    expect(nextGrantReport(KY_TALENT_GRANT, day('2028-04-01')).period.key).toBe('2028-final')
    const late = nextGrantReport(KY_TALENT_GRANT, day('2028-09-02'))
    expect(late).toMatchObject({ overdue: true, daysLeft: -2 })
    expect(daysLeftText(late)).toBe('2 days past due')
  })

  it('the draft PDF carries the report’s goals, words and the Sample mark, and no count under 10', () => {
    const cfg = KY_TALENT_GRANT
    const region = grantRegion(cfg)!
    const next = nextGrantReport(cfg, day('2026-12-24'))
    const r = buildGrantProgram(sampleGrantInput(region, new Date(`${cfg.start}T00:00:00Z`), next.period.to), cfg, region, next.period, { sample: true, now: day('2026-12-24') })
    const pdf = grantDraftReport(r, 'One Louisville', day('2026-12-24'))
    expect(pdf.sections[0].figures[0].label).toContain('goal 500')
    expect(pdf.sections[0].figures[1].label).toContain('goal 1,000')
    expect(pdf.sections[0].figures[0].value).toBe(r.goals.applications.count.text)
    expect(pdf.builtLabel).toMatch(/^Sample figures/)
    expect(pdf.periodLabel).toContain('due August 30, 2027')
    for (const s of pdf.sections) for (const f of s.figures) for (const n of f.value.match(/\d[\d,]*/g) ?? []) {
      const v = Number(n.replace(/,/g, ''))
      if (!f.value.includes('Fewer than')) expect(v === 0 || v >= 10, `${s.key} ${f.label} ${f.value}`).toBe(true)
    }
  })

  it('renders the draft as a PDF', async () => {
    const cfg = KY_TALENT_GRANT
    const region = grantRegion(cfg)!
    const next = nextGrantReport(cfg, day('2026-12-24'))
    const r = buildGrantProgram(sampleGrantInput(region, new Date(`${cfg.start}T00:00:00Z`), next.period.to), cfg, region, next.period, { sample: true })
    const pdf = await renderAnnualReportPdf(grantDraftReport(r, 'One Louisville', day('2026-12-24')))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  }, 30_000)
})

describe('Simple view', () => {
  const admin: TabVisibility = {
    tokens: new Set<AccessToken>(['INSTITUTION_ADMIN']),
    workspaces: ['orghome', 'talent', 'jobs', 'employers', 'partners', 'market', 'region', 'reports', 'settings', 'hub', 'wfhub', 'partnerhub', 'business', 'education', 'admin', 'workforce', 'execed'],
    kind: 'workforce',
    orgType: 'ECONOMIC_DEVELOPMENT',
    isDemo: true,
    features: portalFeaturesOf({}, 'ECONOMIC_DEVELOPMENT'),
  }
  const view = (signals: SimpleViewSignals) => ({ on: true, signals, features: admin.features })

  it('is off by default, stored next to the feature switches without touching them', () => {
    expect(simpleViewOn({})).toBe(false)
    const ef = withSimpleView({ portalFeatures: { programs: true }, other: 1 }, true)
    expect(simpleViewOn(ef)).toBe(true)
    expect(ef).toEqual({ portalFeatures: { programs: true, simpleView: true }, other: 1 })
    expect(portalFeaturesOf(ef, 'ECONOMIC_DEVELOPMENT').programs).toBe(true)
  })

  it('never hides Home, Talent, Jobs, Reports or Settings, whatever the data', () => {
    expect([...SIMPLE_VIEW_PROTECTED]).toEqual(['orghome', 'talent', 'jobs', 'reports', 'settings'])
    for (const s of SIMPLE_VIEW_PROTECTED) {
      const tabs = getWorkspace(s)!.tabs
      expect(navTabs(s, tabs, view(NO_SIGNALS)), s).toEqual(tabs)
      for (const t of tabs) expect(simpleViewHides(s, t.key, NO_SIGNALS), `${s}:${t.key}`).toBeNull()
    }
  })

  it('hides pages with nothing of the organization’s own, and keeps them once there is', () => {
    expect(simpleViewHides('employers', 'members', NO_SIGNALS)).toBeTruthy()
    expect(simpleViewHides('employers', 'members', { ...NO_SIGNALS, memberCompanies: 1 })).toBeNull()
    expect(simpleViewHides('partners', 'universities', { ...NO_SIGNALS, partners: 3 })).toBeNull()
    expect(simpleViewHides('employers', 'layoffs', NO_SIGNALS, { rapidResponse: true })).toBeNull()
    expect(simpleViewHides('region', 'incentives', NO_SIGNALS, { businessAttraction: true })).toBeNull()
    expect(simpleViewHides('market', 'peers', { ...NO_SIGNALS, trackedMarkets: 3 })).toBeNull()
    expect(simpleViewHides('market', 'hiring', { ...NO_SIGNALS, trackedMarkets: 3 })).toBeTruthy()
    // Off: every tab stays.
    const tabs = getWorkspace('market')!.tabs
    expect(navTabs('market', tabs, { on: false, signals: NO_SIGNALS })).toEqual(tabs)
  })

  it('One Louisville demo: what it hides', () => {
    const demo: SimpleViewSignals = { memberCompanies: 8, partners: 16, referrals: 3, layoffResponses: 4, introductions: 0, trackedMarkets: 3 }
    const hidden = WORKFORCE_SECTIONS.flatMap((s) => getWorkspace(s)!.tabs.filter((t) => tabVisible(t, admin) && simpleViewHides(s, t.key, demo, admin.features)).map((t) => `${s}:${t.key}`))
    expect(hidden).toEqual(['employers:hiring', 'employers:introductions', 'partners:suggested', 'market:hiring', 'market:local', 'market:ai', 'region:incentives'])
  })

  it('hidden pages still route: the page route decides by tabVisible alone, and only its page rows use Simple view', () => {
    for (const s of WORKFORCE_SECTIONS) for (const t of getWorkspace(s)!.tabs) {
      if (simpleViewHides(s, t.key, NO_SIGNALS) && tabVisible(t, { ...admin, isDemo: false })) expect(tabVisible(t, admin), `${s}:${t.key}`).toBe(true)
    }
    const page = readFileSync('src/app/i/[slug]/(portal)/[workspace]/[[...tab]]/page.tsx', 'utf8')
    // The routing list is built without Simple view; navTabs feeds only the page rows (navList).
    expect(page).toMatch(/const tabs = tabsFor\(ctx\.tokens, config\.key, modules, kind\)\.filter\(\(t\) => tabVisible\(t, vis\)[^\n]*\n/)
    expect(page.match(/navTabs\(/g)).toHaveLength(1)
    expect(page).toMatch(/const navShown = new Set\(navTabs\(config\.key, tabs, simple\)/)
    expect(page.indexOf('navTabs(')).toBeGreaterThan(page.indexOf('if (!active || (tab && tab.length > 1)) notFound()'))
  })
})
