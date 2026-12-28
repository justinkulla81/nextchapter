import { describe, expect, it } from 'vitest'
import { WORKFORCE_SECTIONS, getWorkspace, regionSectionLabel, sectionHomeOf, sourceChain, tabVisible, tabsFor, type AccessToken, type TabVisibility } from '@/lib/higher-ed/workspaces'
import { PORTAL_FEATURE_KEYS, defaultPortalFeatureOn, portalFeaturesOf, withPortalFeature } from '@/lib/workforce/portal-features'

// Section tabs with a screen of their own (src/components/higher-ed/screens.tsx), not only their hub's.
const OWN_SCREENS = new Set(['talent:campaigns', 'talent:internships', 'partners:universities', 'partners:workforce', 'partners:other', 'employers:introductions', 'settings:features', 'settings:region'])

const admin: TabVisibility = {
  tokens: new Set<AccessToken>(['INSTITUTION_ADMIN']),
  workspaces: ['orghome', 'talent', 'jobs', 'employers', 'partners', 'market', 'region', 'reports', 'settings', 'hub', 'wfhub', 'partnerhub', 'business', 'education', 'admin', 'workforce', 'execed'],
  kind: 'workforce',
  orgType: 'CHAMBER',
  isDemo: false,
}

describe('the 9 sections (owner, 2026-12-22)', () => {
  it('has 9 sections, every tab in a sub-section with one line on what to do', () => {
    expect(WORKFORCE_SECTIONS).toHaveLength(9)
    for (const s of WORKFORCE_SECTIONS) {
      const ws = getWorkspace(s)!
      expect(ws.does, s).toBeTruthy()
      expect(ws.orgKind).toBe('workforce')
      for (const t of ws.tabs) {
        expect(t.group, `${s}:${t.key}`).toBeTruthy()
        expect(t.does, `${s}:${t.key}`).toBeTruthy()
        // Every tab shows an existing screen: its own, or one its `from` chain names.
        if (!OWN_SCREENS.has(`${s}:${t.key}`)) expect(sourceChain(t).length, `${s}:${t.key}`).toBeGreaterThan(0)
      }
    }
  })

  it('sends every old hub address to a section page that exists', () => {
    for (const key of ['hub', 'wfhub', 'partnerhub', 'business', 'education', 'admin'] as const) {
      expect(getWorkspace(key)!.legacyFor).toBe('workforce')
      for (const t of getWorkspace(key)!.tabs) {
        const to = sectionHomeOf(key, t.key)
        expect(WORKFORCE_SECTIONS as readonly string[], `${key}:${t.key}`).toContain(to.workspace)
        if (to.tab) expect(getWorkspace(to.workspace)!.tabs.some((x) => x.key === to.tab), `${key}:${t.key} → ${to.workspace}:${to.tab}`).toBe(true)
      }
    }
    expect(sectionHomeOf('hub', 'participants')).toEqual({ workspace: 'talent', tab: 'candidates' })
    expect(sectionHomeOf('hub', undefined)).toEqual({ workspace: 'orghome', tab: 'needs' })
    expect(sectionHomeOf('wfhub', 'board')).toEqual({ workspace: 'reports', tab: 'board' })
    expect(sectionHomeOf('hub', 'applications')).toEqual({ workspace: 'region', tab: 'applications' })
    expect(sectionHomeOf('admin', 'users')).toEqual({ workspace: 'settings', tab: 'staff' })
    expect(sectionHomeOf('hub', 'pipeline')).toEqual({ workspace: 'talent', tab: 'candidates' })
    expect(sectionHomeOf('hub', 'local')).toEqual({ workspace: 'settings', tab: 'region' })
  })

  it('hides switched-off features and demo-only pages from a real chamber', () => {
    const features = portalFeaturesOf(null, 'CHAMBER')
    const shown = tabsFor(admin.tokens, 'talent', undefined, 'workforce').filter((t) => tabVisible(t, { ...admin, features })).map((t) => t.key)
    expect(shown).toEqual(['candidates', 'relocators', 'campaigns', 'skills', 'snapshot'])
    const board = portalFeaturesOf(null, 'WORKFORCE_BOARD')
    const boardShown = tabsFor(admin.tokens, 'talent', undefined, 'workforce').filter((t) => tabVisible(t, { ...admin, orgType: 'WORKFORCE_BOARD', features: board })).map((t) => t.key)
    expect(boardShown).toContain('rapid')
    expect(boardShown).toContain('cohorts')
    expect(boardShown).not.toContain('retention')
    expect(boardShown).not.toContain('coach') // the sample coach view is demo only
  })

  it('keeps the Admin pages a workforce hub shows (their Admin tab is college-only)', () => {
    const settings = tabsFor(admin.tokens, 'settings', undefined, 'workforce').filter((t) => tabVisible(t, admin)).map((t) => t.key)
    expect(settings).toEqual(expect.arrayContaining(['staff', 'people', 'public', 'page', 'branding', 'region', 'features', 'package', 'privacy', 'activity', 'exports']))
  })

  it('names the Region section after the region', () => {
    expect(regionSectionLabel('Louisville, KY-IN')).toBe('Louisville')
    expect(regionSectionLabel('Louisville metro')).toBe('Louisville')
    expect(regionSectionLabel(null)).toBe('Our region')
  })
})

describe('feature switches', () => {
  it('defaults by organization type', () => {
    expect(PORTAL_FEATURE_KEYS).toHaveLength(8)
    expect(PORTAL_FEATURE_KEYS.filter((k) => defaultPortalFeatureOn('CHAMBER', k))).toEqual(['grantApplications'])
    expect(PORTAL_FEATURE_KEYS.filter((k) => defaultPortalFeatureOn('WORKFORCE_BOARD', k)).sort()).toEqual(['coaching', 'grantApplications', 'outplacement', 'programs', 'rapidResponse'])
  })
  it('keeps an admin’s choice and every other setting', () => {
    const ef = withPortalFeature({ modules: { x: true } }, 'retention', true)
    expect(ef.modules).toEqual({ x: true })
    expect(portalFeaturesOf(ef, 'CHAMBER').retention).toBe(true)
    expect(portalFeaturesOf(withPortalFeature(ef, 'grantApplications', false), 'CHAMBER').grantApplications).toBe(false)
  })
})
