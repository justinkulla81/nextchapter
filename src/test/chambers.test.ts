import { describe, expect, it } from 'vitest'
import { chamberKey, chamberScope, dedupeChambers, isChamberRow, isLocalChamberName, toChamber, type IrsRow } from '@/lib/chambers/classify'
import { percentile, scoreChamber, scoreReason, CHAMBER_WEIGHTS, type ChamberSignals } from '@/lib/chambers/score'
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
  const dist = { layoffs: [1, 2, 3, 4], hiring: [10, 20, 30, 40], ai: [0.1, 0.2, 0.3, 0.4], relocation: [-5, 0, 5, 10] }
  const base: ChamberSignals = {
    regionLabel: 'Springfield, IL', layoffs: { workers: 900, per1k: 4 }, hiringPer1k: 40, aiShare: 0.4, migrationPer1k: 10, migrationYear: 2025,
    laborForce: 3_000_000, revenue: 10_000_000, stateGrant: 'State talent grant', ownBoard: { url: 'https://jobs.example.org' },
  }

  it('puts a chamber high on every part at the maximum', () => {
    const s = scoreChamber(base, dist)
    expect(s.parts.reduce((t, p) => t + p.max, 0)).toBe(100)
    expect(s.total).toBeGreaterThan(90)
    expect(s.coverage).toBe(1)
    expect(Object.keys(CHAMBER_WEIGHTS).sort()).toEqual(s.parts.map((p) => p.key).sort())
  })

  it('scores unknown parts at half and marks them unknown', () => {
    const s = scoreChamber({ ...base, layoffs: null, hiringPer1k: null, aiShare: null, migrationPer1k: null, laborForce: null, revenue: null, stateGrant: undefined, ownBoard: null }, dist)
    const unknown = s.parts.filter((p) => !p.known)
    expect(unknown.map((p) => p.key).sort()).toEqual(['ai', 'funding', 'hiring', 'layoffs', 'relocation', 'size'])
    for (const p of unknown) expect(p.points).toBe(p.max / 2)
    expect(s.parts.find((p) => p.key === 'board')!.points).toBe(0)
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

describe('Form 990 leader', () => {
  const xml = `<Return><ReturnHeader><BusinessOfficerGrp><PersonNm>JANE DOE</PersonNm><PersonTitleTxt>CFO</PersonTitleTxt></BusinessOfficerGrp></ReturnHeader>
    <IRS990><PrincipalOfficerNm>CHRISTY GILLENWATER</PrincipalOfficerNm><WebsiteAddressTxt>WWW.OKCCHAMBER.COM</WebsiteAddressTxt>
    <Form990PartVIISectionAGrp><PersonNm>GILLENWATER CHRISTY</PersonNm><TitleTxt>PRESIDENT &amp; CEO</TitleTxt><ReportableCompFromOrgAmt>563999</ReportableCompFromOrgAmt></Form990PartVIISectionAGrp>
    <Form990PartVIISectionAGrp><PersonNm>ROSE TERESA</PersonNm><TitleTxt>BOARD CHAIR</TitleTxt><ReportableCompFromOrgAmt>0</ReportableCompFromOrgAmt></Form990PartVIISectionAGrp></IRS990></Return>`

  it('takes the principal officer, their title and the website', () => {
    expect(parse990(xml)).toEqual({ leader: { name: 'Christy Gillenwater', title: 'President & CEO', firstLast: true }, website: 'www.okcchamber.com' })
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
