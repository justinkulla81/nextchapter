import { describe, expect, it } from 'vitest'
import { chamberKey, chamberScope, dedupeChambers, isChamberRow, isLocalChamberName, toChamber, type IrsRow } from '@/lib/chambers/classify'
import { estimateMembers, percentile, scoreChamber, scoreReason, CHAMBER_WEIGHTS, type ChamberSignals } from '@/lib/chambers/score'
import { orderPartners, ownDomain } from '@/lib/chambers/link'
import type { SiteSignals } from '@/lib/chambers/site-read'
import { parse990, splitName } from '@/lib/chambers/form990'

const row = (o: Partial<IrsRow>): IrsRow => ({
  EIN: '123456789', NAME: 'SPRINGFIELD AREA CHAMBER OF COMMERCE', CITY: 'SPRINGFIELD', STATE: 'IL', ZIP: '62701-0000', SUBSECTION: '06', NTEE_CD: 'S41',
  STATUS: '01', REVENUE_AMT: '850000', INCOME_AMT: '900000', ASSET_AMT: '100', RULING: '195301', TAX_PERIOD: '202412', ...o,
})

describe('chamber classifier', () => {
  it('keeps local chambers and metro business partnerships', () => {
    expect(isChamberRow(row({}))).toBe(true)
    expect(isChamberRow(row({ NAME: 'GREATER HOUSTON PARTNERSHIP INC', NTEE_CD: 'S41' }))).toBe(true)
    expect(isChamberRow(row({ NAME: 'CHARLOTTE REGIONAL BUSINESS ALLIANCE', NTEE_CD: '' }))).toBe(true)
    expect(isChamberRow(row({ NAME: 'HISPANIC CHAMBER OF COMMERCE OF SAN ANTONIO' }))).toBe(true)
  })

  it('drops trade associations, music, national, bilateral, foundations and side bodies', () => {
    expect(isChamberRow(row({ NAME: 'ROCKY MOUNTAIN INSURANCE ASSOCIATION' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'SPRINGFIELD CHAMBER MUSIC SOCIETY' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'UNITED STATES HISPANIC CHAMBER OF COMMERCE' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'ITALIAN AMERICAN CHAMBER OF COMMERCE', CITY: 'CHICAGO' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'SPRINGFIELD CHAMBER FOUNDATION', SUBSECTION: '03' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'ILLINOIS CHAMBER OF COMMERCE EXECUTIVES' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'SPRINGFIELD JAYCEES' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'CHAMBER OF DIGITAL COMMERCE' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'CHAMBER OF PROGRESS' }))).toBe(false)
    expect(isChamberRow(row({ NAME: 'CONNECTED COMMERCE COUNCIL' }))).toBe(false)
    expect(isChamberRow(row({ STATUS: '12' }))).toBe(false)
    expect(isChamberRow(row({ STATE: 'PR' }))).toBe(false)
  })

  it('lets a nationality chamber through when its name is clearly local', () => {
    expect(isLocalChamberName('Korean American Chamber of Commerce of Greater Washington', 'Fairfax', 'VA')).toBe(true)
    expect(isLocalChamberName('Greater Philadelphia Chamber', 'Philadelphia', 'PA')).toBe(true)
    expect(isLocalChamberName('African American Chamber of Commerce of Montgomery County', 'Rockville', 'MD')).toBe(true)
  })

  it('marks statewide chambers', () => {
    expect(chamberScope('KENTUCKY CHAMBER OF COMMERCE INC', 'KY')).toBe('STATE')
    expect(chamberScope('Oklahoma State Chamber of Commerce and Associated Industries', 'OK')).toBe('STATE')
    expect(chamberScope('MONTANA CHAMBER OF COMMERCE OF LAUREL', 'MT')).toBe('LOCAL')
    expect(chamberScope('GREATER LOUISVILLE INC', 'KY')).toBe('LOCAL')
  })

  it('keys a chamber by its distinctive words and keeps the bigger of two rows for one town', () => {
    expect(chamberKey('Greater Springfield Area Chamber of Commerce, Inc.')).toBe(chamberKey('Springfield Chamber of Commerce'))
    expect(chamberKey('Metropolitan Atlanta Chamber of Commerce Inc')).toBe(chamberKey('Metro Atlanta Chamber'))
    const a = toChamber(row({ EIN: '1', REVENUE_AMT: '100', INCOME_AMT: '100' }))
    const b = toChamber(row({ EIN: '2', NAME: 'GREATER SPRINGFIELD CHAMBER OF COMMERCE INC', REVENUE_AMT: '5000', INCOME_AMT: '5000' }))
    const c = toChamber(row({ EIN: '3', CITY: 'CHATHAM' }))
    expect(dedupeChambers([a, b, c]).map((x) => x.ein).sort()).toEqual(['2', '3'])
    expect(a.zip).toBe('62701')
  })
})

describe('chamber lead score', () => {
  const dist = { layoffs: [1, 2, 3, 4], hiring: [10, 20, 30, 40], ai: [0.1, 0.2, 0.3, 0.4], relocation: [-5, 0, 5, 10], unemployment: [2, 3, 4, 5], wioa: [5, 10, 15, 20] }
  const hit = (phrase: string, page = 'https://springfieldchamber.org/about') => ({ phrase, page })
  const signals: SiteSignals = {
    pages: ['https://springfieldchamber.org/'],
    members: { count: 2500, phrase: 'more than 2,500 members', page: 'https://springfieldchamber.org/membership' },
    software: [{ vendor: 'GrowthZone / ChamberMaster', page: 'https://springfieldchamber.org/' }],
    jobBoards: [{ vendor: 'Getro', page: 'https://springfieldchamber.org/jobs' }],
    talentVendors: [],
    workforce: { ...hit('partners with KentuckianaWorks on rapid response'), level: 'board' },
    businessAttraction: hit('site selection services'),
    runsEdo: hit('chamber and economic development organization'),
    talentAttraction: hit('move to Springfield'),
    themes: { innovation: hit('an innovative region'), unemployment: hit('helping laid-off workers'), ai: hit('AI and the future of work') },
    rfps: [{ title: 'RFP: talent attraction campaign', url: 'https://springfieldchamber.org/rfp.pdf', page: 'https://springfieldchamber.org/rfps', related: true }],
    awards: [],
  }
  const base: ChamberSignals = {
    regionLabel: 'Springfield, IL', layoffs: { workers: 900, per1k: 4 }, hiringPer1k: 40, aiShare: 0.4, migrationPer1k: 10, migrationYear: 2025,
    laborForce: 3_000_000, revenue: 10_000_000, unemploymentRate: 5, claims: { state: 'IL', change: 0.3, last4: 40_000 },
    wioa: { state: 'IL', dollars: 120e6, perWorker: 20, year: 'PY2026' }, openBids: { count: 2, local: 'Career services RFP (Springfield Works)', example: 'Career services RFP' },
    stateGrants: { count: 4, ai: 2, example: 'AI upskilling fund' }, ownBoard: { url: 'https://jobs.example.org' },
    site: { status: 'ok', signals }, combined: true,
    awards: [{ title: 'Workforce training for polymer jobs', amount: 3_084_371, date: '2025-01-15', agency: 'Department of Commerce', url: 'https://www.usaspending.gov/award/X', related: true }],
    crmRfps: [],
  }

  it('totals 100 across twelve parts and puts a chamber high on every part at the maximum', () => {
    const s = scoreChamber(base, dist)
    expect(s.parts.reduce((t, p) => t + p.max, 0)).toBe(100)
    expect(Object.values(CHAMBER_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100)
    expect(s.total).toBeGreaterThan(90)
    expect(s.coverage).toBe(1)
    expect(Object.keys(CHAMBER_WEIGHTS).sort()).toEqual(s.parts.map((p) => p.key).sort())
  })

  it('scores unknown parts at half and marks them unknown, saying why', () => {
    const s = scoreChamber({ ...base, layoffs: null, hiringPer1k: null, aiShare: null, migrationPer1k: null, laborForce: null, revenue: null,
      site: { status: 'blocked', signals: null }, combined: false, awards: undefined, ownBoard: null }, dist)
    const unknown = s.parts.filter((p) => !p.known)
    expect(unknown.map((p) => p.key).sort()).toEqual(['ai', 'competitors', 'hiring', 'layoffs', 'members', 'mission', 'relocation', 'rfps', 'size', 'workforce', 'attraction'].sort())
    for (const p of unknown) expect(p.points).toBe(p.max / 2)
    expect(s.parts.find((p) => p.key === 'workforce')!.note).toMatch(/blocks automated readers/)
  })

  it('funding is more than revenue: unemployment, claims, WIOA, bids and grants each say why', () => {
    const f = scoreChamber(base, dist).parts.find((p) => p.key === 'funding')!
    expect(f.note).toMatch(/\$10M revenue/)
    expect(f.note).toMatch(/unemployment 5%/)
    expect(f.note).toMatch(/IL jobless claims up 30%/)
    expect(f.note).toMatch(/WIOA/)
    expect(f.note).toMatch(/its own workforce board/)
    expect(f.note).toMatch(/2 about AI/)
    const poor = scoreChamber({ ...base, revenue: 0, unemploymentRate: 2, claims: { state: 'IL', change: -0.1, last4: 1 }, wioa: { ...base.wioa!, perWorker: 5 },
      openBids: { count: 0, local: null, example: null }, stateGrants: { count: 0, ai: 0, example: null } }, dist).parts.find((p) => p.key === 'funding')!
    expect(poor.points).toBeLessThan(1.5)
  })

  it('reads members from the site, else estimates them from revenue and says so', () => {
    expect(scoreChamber(base, dist).parts.find((p) => p.key === 'members')!.note).toMatch(/^2,500 members, from its website/)
    const est = scoreChamber({ ...base, revenue: 450_000, site: { status: 'ok', signals: { ...signals, members: null } } }, dist).parts.find((p) => p.key === 'members')!
    expect(est.note).toMatch(/^Estimate: about 500 members/)
    expect(estimateMembers(6_500_000)).toBeGreaterThan(2000)
  })

  it('treats chamber software as an integration point and a job board as a switch prospect', () => {
    const only = { ...signals, jobBoards: [], talentVendors: [] }
    const sw = scoreChamber({ ...base, ownBoard: null, site: { status: 'ok', signals: only } }, dist).parts.find((p) => p.key === 'competitors')!
    expect(sw.points).toBe(3)
    expect(sw.note).toMatch(/integration point/)
    const jb = scoreChamber(base, dist).parts.find((p) => p.key === 'competitors')!
    expect(jb.points).toBe(6)
    expect(jb.note).toMatch(/switch prospect/)
  })

  it('quotes the phrase and page for workforce, attraction and what it says it cares about', () => {
    const s = scoreChamber(base, dist)
    expect(s.parts.find((p) => p.key === 'workforce')!.note).toMatch(/KentuckianaWorks.*springfieldchamber\.org\/about/)
    expect(s.parts.find((p) => p.key === 'mission')!.note).toMatch(/AI or the future of work: "AI and the future of work"/)
    expect(s.parts.find((p) => p.key === 'attraction')!.note).toMatch(/economic development org.*talent: "move to Springfield"/)
    const none = scoreChamber({ ...base, combined: false, site: { status: 'ok', signals: { ...signals, workforce: null, runsEdo: null, businessAttraction: null, talentAttraction: null, themes: { innovation: null, unemployment: null, ai: null } } } }, dist)
    expect(none.parts.find((p) => p.key === 'mission')!.points).toBe(0)
    expect(none.parts.find((p) => p.key === 'attraction')!.points).toBe(0)
  })

  it('counts RFPs it put out and related grants it won, with the link', () => {
    const r = scoreChamber(base, dist).parts.find((p) => p.key === 'rfps')!
    expect(r.points).toBe(10)
    expect(r.note).toMatch(/\$3\.1M Department of Commerce grant \(2025\).*usaspending\.gov/)
    expect(r.note).toMatch(/talent attraction campaign/)
    const nothing = scoreChamber({ ...base, awards: [], site: { status: 'ok', signals: { ...signals, rfps: [] } } }, dist).parts.find((p) => p.key === 'rfps')!
    expect(nothing.points).toBe(0)
    expect(nothing.known).toBe(true)
  })

  it('gives no layoff points for an area with no notices, and explains each part', () => {
    const s = scoreChamber({ ...base, layoffs: { workers: 0, per1k: 0 } }, dist)
    expect(s.parts.find((p) => p.key === 'layoffs')!.points).toBe(0)
    expect(scoreReason(s)).toMatch(/\S/)
    expect(s.parts.every((p) => p.note.length > 10)).toBe(true)
  })

  it('ranks with ties split', () => {
    expect(percentile([1, 2, 2, 3], 2)).toBe(0.5)
    expect(percentile([1, 2, 3], 0)).toBe(0)
    expect(percentile([], 3)).toBe(0.5)
  })
})

describe('chamber matching (the Louisville case)', () => {
  const edos: Record<string, { state: string; name: string; counties: Set<string> }> = {
    'edo-IN-onesouthernindiana': { state: 'IN', name: 'One Southern Indiana', counties: new Set(['18019', '18043']) },
    'edo-KY-kipda': { state: 'KY', name: 'Kentuckiana Regional Planning', counties: new Set(['21185']) },
    'edo-KY-onelouisville': { state: 'KY', name: 'One Louisville', counties: new Set(['21111']) },
  }
  it('puts the chamber\'s own county EDO first, then its own state, then across a state line', () => {
    expect(orderPartners(Object.keys(edos), { fips: '21111', state: 'KY' }, (id) => edos[id])).toEqual(['edo-KY-onelouisville', 'edo-KY-kipda', 'edo-IN-onesouthernindiana'])
    expect(orderPartners(Object.keys(edos), { fips: '18019', state: 'IN' }, (id) => edos[id])[0]).toBe('edo-IN-onesouthernindiana')
  })
  it('inside a county prefers a county-wide group over another city\'s office (the Beverly Hills case)', () => {
    const la: Record<string, { state: string; name: string; city: string; counties: Set<string> }> = {
      lb: { state: 'CA', name: 'Long Beach, City of', city: 'Long Beach', counties: new Set(['06037']) },
      lacc: { state: 'CA', name: 'Los Angeles Area Chamber of Commerce', city: 'Los Angeles', counties: new Set(['06037']) },
      laedc: { state: 'CA', name: 'Los Angeles County Economic Development Corporation (LAEDC)', city: 'Los Angeles', counties: new Set(['06037']) },
      lacity: { state: 'CA', name: 'Los Angeles, City of', city: 'Los Angeles', counties: new Set(['06037']) },
    }
    expect(orderPartners(Object.keys(la), { fips: '06037', state: 'CA', city: 'Beverly Hills' }, (id) => la[id])[0]).toBe('laedc')
    expect(orderPartners(Object.keys(la), { fips: '06037', state: 'CA', city: 'Beverly Hills' }, (id) => la[id]).at(-1)).toMatch(/lb|lacity/)
    expect(orderPartners(Object.keys(la), { fips: '06037', state: 'CA', city: 'Long Beach' }, (id) => la[id])[0]).toBe('lb')
  })
  it('matches on the chamber\'s own domain, never a shared host', () => {
    expect(ownDomain('https://www.greaterlouisville.com')).toBe('greaterlouisville.com')
    expect(ownDomain('onelouisville.org')).toBe('onelouisville.org')
    expect(ownDomain('https://www.facebook.com/springfieldchamber')).toBeNull()
    expect(ownDomain('https://springfield.growthzoneapp.com')).toBeNull()
    expect(ownDomain('https://www.ci.springfield.il.us')).toBeNull()
    expect(ownDomain('https://www.springfield.gov')).toBeNull()
  })
  it('reads the DBA name on the Form 990 (how the legal name is tied to the brand)', () => {
    const xml = `<Return><DoingBusinessAsName><BusinessNameLine1Txt>GREATER LOUISVILLE INC</BusinessNameLine1Txt></DoingBusinessAsName><WebsiteAddressTxt>WWW.GREATERLOUISVILLE.COM</WebsiteAddressTxt></Return>`
    expect(parse990(xml)).toMatchObject({ dba: 'GREATER LOUISVILLE INC', website: 'www.greaterlouisville.com' })
    expect(chamberKey('Greater Louisville Inc')).toBe('louisville')
  })
})

describe('Form 990 leader', () => {
  const xml = `<Return><ReturnHeader><BusinessOfficerGrp><PersonNm>JANE DOE</PersonNm><PersonTitleTxt>CFO</PersonTitleTxt></BusinessOfficerGrp></ReturnHeader>
    <IRS990><PrincipalOfficerNm>CHRISTY GILLENWATER</PrincipalOfficerNm><WebsiteAddressTxt>WWW.OKCCHAMBER.COM</WebsiteAddressTxt>
    <Form990PartVIISectionAGrp><PersonNm>GILLENWATER CHRISTY</PersonNm><TitleTxt>PRESIDENT &amp; CEO</TitleTxt><ReportableCompFromOrgAmt>563999</ReportableCompFromOrgAmt></Form990PartVIISectionAGrp>
    <Form990PartVIISectionAGrp><PersonNm>ROSE TERESA</PersonNm><TitleTxt>BOARD CHAIR</TitleTxt><ReportableCompFromOrgAmt>0</ReportableCompFromOrgAmt></Form990PartVIISectionAGrp></IRS990></Return>`

  it('takes the principal officer, their title and the website', () => {
    expect(parse990(xml)).toEqual({ leader: { name: 'Christy Gillenwater', title: 'President & CEO', firstLast: true }, website: 'www.okcchamber.com', dba: null })
  })

  it('falls back to the best-paid executive, with the name order unknown', () => {
    const r = parse990(xml.replace(/<PrincipalOfficerNm>.*?<\/PrincipalOfficerNm>/, ''))
    expect(r.leader).toEqual({ name: 'Gillenwater Christy', title: 'President & CEO', firstLast: false })
  })

  it('splits a name for the email finder', () => {
    expect(splitName('Jane Q. Doe Jr')).toEqual({ first: 'Jane', last: 'Doe' })
    expect(splitName('Cher')).toBeNull()
  })
})
