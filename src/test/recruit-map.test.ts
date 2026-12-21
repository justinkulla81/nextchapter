import { describe, expect, it } from 'vitest'
import { checkAdfsHost, checkCrmRootUrl, checkServiceAccount } from '@/lib/higher-ed/recruit/map'
import { chooseColumns, rosterRecord, type ColumnMap } from '@/lib/higher-ed/dataverse/map'

describe('Recruit address checks', () => {
  it('keeps the CRM root and drops any path', () => {
    expect(checkCrmRootUrl('https://Recruit.Example.edu/main.aspx?x=1')).toEqual({ url: 'https://recruit.example.edu', host: 'recruit.example.edu' })
    expect(checkCrmRootUrl('http://college.example.edu')).toHaveProperty('error')
    expect(checkCrmRootUrl('https://user:pw@college.example.edu')).toHaveProperty('error')
    expect(checkCrmRootUrl('https://college.example.edu:8443')).toHaveProperty('error')
    expect(checkCrmRootUrl('https://localhost')).toHaveProperty('error')
  })
  it("accepts Ellucian's ADFS hosts and nothing else", () => {
    expect(checkAdfsHost('https://adfs4produs01.elluciancloud.com/')).toEqual({ host: 'adfs4produs01.elluciancloud.com' })
    expect(checkAdfsHost('adfs4testus01.elluciancloud.com')).toEqual({ host: 'adfs4testus01.elluciancloud.com' })
    expect(checkAdfsHost('adfs.evil.test')).toHaveProperty('error')
    expect(checkAdfsHost('adfs4produs01.elluciancloud.com.evil.test')).toHaveProperty('error')
  })
  it('takes ADADMIN service and API accounts', () => {
    expect(checkServiceAccount('ADADMIN\\svc_riverside')).toEqual({ username: 'ADADMIN\\svc_riverside' })
    expect(checkServiceAccount('api_riverside@adadmin.elluciancloud.com')).toHaveProperty('username')
    expect(checkServiceAccount('pat.lee')).toHaveProperty('error')
    expect(checkServiceAccount('ADADMIN\\pat.lee')).toHaveProperty('error')
  })
})

describe('application (opportunity) views', () => {
  const row = {
    opportunityid: 'o1',
    statecode: 1,
    'contact1.contactid': 'c1',
    'contact1.datatel_bannerid': 'B00123',
    'contact1.emailaddress1': 'sam@example.com',
    'contact1.firstname': 'Sam',
    'contact1.lastname': 'Diaz',
    'contact1.donotemail': false,
    datatel_expectedgraduationyear: 2030,
  }
  it('matches linked contact columns on their bare names', () => {
    const m = chooseColumns([row]) as ColumnMap
    expect(m).toMatchObject({ externalId: 'contact1.datatel_bannerid', email: 'contact1.emailaddress1', firstName: 'contact1.firstname', lastName: 'contact1.lastname', doNotEmail: 'contact1.donotemail', classYear: 'datatel_expectedgraduationyear' })
  })
  it('never takes Do Not Email for the email column', () => {
    expect(chooseColumns([{ donotemail: false, firstname: 'A', lastname: 'B' }])).toEqual({ missing: ['email (emailaddress1)'] })
  })
  it('falls back to the linked contact id', () => {
    const { ['contact1.datatel_bannerid']: _, ...noId } = row
    expect((chooseColumns([noId]) as ColumnMap).externalId).toBe('contact1.contactid')
  })
  it('brings applicants in as students; a won application (statecode 1) is not inactive', () => {
    const m = chooseColumns([row]) as ColumnMap
    expect(rosterRecord(row, m, { affiliation: 'STUDENT', table: 'opportunity' })).toEqual({ record: { external_id: 'B00123', email: 'sam@example.com', first_name: 'Sam', last_name: 'Diaz', affiliation: 'STUDENT', class_year: '2030' } })
    expect(rosterRecord({ ...row, statecode: 1 }, m, { table: 'contact' })).toMatchObject({ skip: 'inactive' })
  })
})

describe('Ellucian CRM products', async () => {
  const { ELLUCIAN_CRM } = await import('@/lib/higher-ed/recruit/products')
  it('brings Recruit in as students from applications or contacts, CRM Advance as alumni from contacts', () => {
    expect(ELLUCIAN_CRM.RECRUIT).toMatchObject({ defaultAffiliation: 'STUDENT', tables: ['opportunity', 'contact'] })
    expect(ELLUCIAN_CRM.ADVANCE).toMatchObject({ defaultAffiliation: 'ALUM', tables: ['contact'], key: 'advance' })
  })
})
