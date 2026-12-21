import { describe, expect, it } from 'vitest'
import { parseCompanyList, parsePartnerList, parseStaffList, countStatuses } from '@/lib/workforce/bulk-invite'
import { orgKindFor, personPresetFor, PERSON_PRESETS, ORG_PRESETS } from '@/lib/workforce/access-presets'
import { ECO_KINDS } from '@/lib/workforce/ecosystem'
import { currentSetupStep, nextSetupStep, readSkipped, readTrackedMarkets, setupSteps, SETUP_STEPS, type SetupFacts } from '@/lib/workforce/setup-sequence'
import { staffMfaBlocks, staffMfaRequiredIn } from '@/lib/higher-ed/staff-mfa'

describe('parseStaffList', () => {
  it('reads a header CSV with a role column and the default for blank roles', () => {
    const rows = parseStaffList('name,email,access\nJordan Lee,Jordan.Lee@org.org,View only\nSam Ortiz,sam@org.org,', 'colleague_full')
    expect(rows).toEqual([
      { line: 2, name: 'Jordan Lee', email: 'jordan.lee@org.org', preset: 'colleague_view', status: 'ok' },
      { line: 3, name: 'Sam Ortiz', email: 'sam@org.org', preset: 'colleague_full', status: 'ok' },
    ])
  })
  it('reads pasted lines in "Name <email>" form and flags duplicates, shared inboxes and bad rows', () => {
    const rows = parseStaffList('Pat Moore <pat@org.org>\npat@org.org\ninfo@org.org\nnot an email\nKim Diaz, kim@org.org, nonsense-role', 'colleague_full')
    expect(rows.map((r) => r.status)).toEqual(['ok', 'duplicate', 'role_mailbox', 'invalid_email', 'ok'])
    expect(rows[0].name).toBe('Pat Moore')
    expect(rows[4]).toMatchObject({ name: 'Kim Diaz nonsense-role', preset: 'colleague_full' })
  })
  it('rejects a role column it does not recognize instead of guessing', () => {
    expect(parseStaffList('email,role\na@org.org,superuser', 'colleague_full')[0].status).toBe('unknown_role')
  })
  it('reads tab-separated rows pasted from a spreadsheet', () => {
    expect(parseStaffList('Ann Lu\tann@org.org\tadmin', 'colleague_full')[0]).toMatchObject({ name: 'Ann Lu', preset: 'administrator', status: 'ok' })
  })
})

describe('parsePartnerList', () => {
  it('maps the type column to a preset or an ecosystem kind and keeps rows with no contact', () => {
    const rows = parsePartnerList('organization,type,contact name,email\nJefferson County,County,Pat Moore,pat@county.gov\nGreater Lexington Chamber,Chamber,,\nKCTCS,Training provider,,\njefferson county,,,', 'county_partner')
    expect(rows.map((r) => [r.kind, r.preset, r.status])).toEqual([
      ['COMMUNITY', 'county_partner', 'ok'],
      ['CHAMBER', 'neighbor_region', 'ok'],
      ['COLLEGE', 'higher_ed_partner', 'ok'],
      ['COMMUNITY', 'county_partner', 'duplicate'],
    ])
    expect(rows[0]).toMatchObject({ contactName: 'Pat Moore', email: 'pat@county.gov' })
    expect(rows[1].email).toBeNull()
  })
  it('reads headerless lines with the email anywhere', () => {
    expect(parsePartnerList('Bullitt County EDA, jo@bullitt.org, Economic development', 'county_partner')[0]).toMatchObject({ org: 'Bullitt County EDA', email: 'jo@bullitt.org', kind: 'ECON_DEV' })
  })
})

describe('parseCompanyList', () => {
  it('reads the One Louisville member directory shape', () => {
    const csv = 'member_id,name,categories,city,state,address,website,domain\n3985862,&Well,Advertising/Marketing,Louisville,KY,"400 West Market Street, Suite 1400, Louisville, KY 40202",https://and-well.com/,and-well.com\n1,&Well,X,Louisville,KY,,,\n2,,X,,,,,'
    const rows = parseCompanyList(csv)
    expect(rows[0]).toMatchObject({ name: '&Well', industry: 'Advertising/Marketing', city: 'Louisville', state: 'KY', contactEmail: null, status: 'ok' })
    expect(rows.map((r) => r.status)).toEqual(['ok', 'duplicate', 'missing_name'])
    expect(countStatuses(rows)).toEqual({ ok: 1, skipped: 2 })
  })
})

describe('access presets', () => {
  it('every person preset maps onto an existing role, and a viewer onto a workspace', () => {
    for (const p of PERSON_PRESETS) {
      expect(p.role).toBeTruthy()
      if (p.role === 'VIEWER') expect(p.workspace).toBe('hub')
    }
    expect(personPresetFor('Colleague (full)')?.key).toBe('colleague_full')
    expect(personPresetFor('read-only')?.key).toBe('colleague_view')
  })
  it('every organization preset is an ecosystem kind', () => {
    const kinds = ECO_KINDS.map((k) => k.key as string)
    for (const p of ORG_PRESETS) expect(kinds).toContain(p.kind)
    expect(orgKindFor('Funder or foundation', ECO_KINDS)).toEqual({ kind: 'FUNDER', preset: null })
    expect(orgKindFor('nope', ECO_KINDS)).toBeNull()
  })
})

describe('setup sequence', () => {
  const facts: SetupFacts = { orgSaved: true, region: { label: 'Louisville, KY', radiusMiles: 40 }, trackedMarkets: [], campaigns: 0, rulesSaved: false, otherStaff: 0, staffRoles: true, staffDrafted: 0, partnersInvited: 0, partnersJoined: 0, memberCompanies: 0, partnersDrafted: 0 }
  it('is a registry of eight steps in the owner’s order, each with what, why and how', () => {
    expect(SETUP_STEPS.map((s) => s.key)).toEqual(['org', 'people', 'region', 'markets', 'industries', 'campaign', 'rules', 'partners'])
    for (const s of setupSteps(facts)) expect(s.title && s.why && s.how).toBeTruthy()
  })
  it('resumes at the first step neither done nor skipped, and shows the payoff once done', () => {
    const steps = setupSteps(facts)
    expect(steps[2].payoff).toBe('Jobs within 40 miles of Louisville, KY rank first.')
    expect(currentSetupStep(steps, [])).toBe('people')
    expect(currentSetupStep(steps, ['people'])).toBe('markets')
    expect(currentSetupStep(steps, ['people', 'markets'])).toBe('industries')
    expect(currentSetupStep(steps, ['people'], 'region')).toBe('region')
    expect(currentSetupStep(steps, ['people', 'markets', 'industries', 'campaign', 'rules', 'partners'])).toBeNull()
    expect(nextSetupStep(steps, 'partners')).toBe('people')
  })
  it('counts a send list as the step done, with nothing sent', () => {
    const steps = setupSteps({ ...facts, staffDrafted: 3, partnersDrafted: 2 })
    expect(steps.find((s) => s.key === 'people')?.payoff).toBe('3 people on your send list.')
    expect(steps.find((s) => s.key === 'partners')?.done).toBe(true)
  })
  it('counts the Industries step done once an industry is tracked', () => {
    expect(setupSteps(facts).find((s) => s.key === 'industries')?.done).toBe(false)
    const done = setupSteps({ ...facts, trackedIndustries: ['52', '48-49'] }).find((s) => s.key === 'industries')
    expect(done?.done).toBe(true)
    expect(done?.payoff).toBe('Tracking 2 industries.')
  })
  it('reads stored settings defensively', () => {
    expect(readSkipped(['people', 'bogus', 3])).toEqual(['people'])
    expect(readTrackedMarkets(['34980', '34980', 'x', '19100'])).toEqual(['34980', '19100'])
    expect(readTrackedMarkets('34980')).toEqual([])
  })
})

describe('staff two-step login', () => {
  it('applies only to a person’s own staff seat on the org login, in a staff workspace', () => {
    const base = { required: true, mode: 'own', via: 'org', staffSeats: 1, workspace: 'hub' }
    expect(staffMfaBlocks(base)).toBe(true)
    expect(staffMfaBlocks({ ...base, required: false })).toBe(false)
    expect(staffMfaBlocks({ ...base, mode: 'view-as' })).toBe(false)
    expect(staffMfaBlocks({ ...base, staffSeats: 0 })).toBe(false)
    expect(staffMfaBlocks({ ...base, workspace: 'candidate' })).toBe(false)
    expect(staffMfaBlocks({ ...base, via: 'candidate' })).toBe(false)
    expect(staffMfaRequiredIn({ requireStaffMfa: true })).toBe(true)
    expect(staffMfaRequiredIn({ requireStaffMfa: 'yes' })).toBe(false)
  })
})
