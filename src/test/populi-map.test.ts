import { describe, expect, it } from 'vitest'
import { checkPopuliHost, isPopuliKey, rosterRecord, tagFilter } from '@/lib/higher-ed/populi/map'

it('checkPopuliHost takes the school host only', () => {
  expect(checkPopuliHost('https://Riverside.populiweb.com/router/')).toEqual({ host: 'riverside.populiweb.com' })
  expect(checkPopuliHost('riverside.populiweb.com.evil.test')).toHaveProperty('error')
  expect(checkPopuliHost('populi.co')).toHaveProperty('error')
})

it('isPopuliKey wants an sk_ key', () => {
  expect(isPopuliKey('sk_j4U265CpkDEIXSAYwAVV1ryf2hiYo')).toBe(true)
  expect(isPopuliKey('sk_sandbox_j4U265CpkDEIXSAY')).toBe(true)
  expect(isPopuliKey('Bearer x')).toBe(false)
})

it('tagFilter is the documented report filter shape', () => {
  expect(tagFilter({ id: '443936', name: 'Alumni' })).toEqual({ '0': { logic: 'ALL', fields: [{ name: 'tag', value: { display_text: 'Alumni', id: '443936' }, positive: '1' }] } })
})

describe('rosterRecord', () => {
  const p = { id: 123, first_name: 'Patricia', preferred_name: 'Pat', last_name: 'Lee', status: 'active', deceased_date: null, private_profile: false, report_data: { contact_primary_email: 'Pat@Example.edu', visible_student_id: '20190042', is_alum: 1 } }
  it('maps an alum, preferring the preferred name and the visible student ID', () => {
    expect(rosterRecord(p)).toEqual({ record: { external_id: '20190042', email: 'pat@example.edu', first_name: 'Pat', last_name: 'Lee', affiliation: 'ALUM' } })
  })
  it('marks a non-alum as a student and falls back to the Populi ID', () => {
    expect(rosterRecord({ ...p, report_data: { ...p.report_data, is_alum: 0, visible_student_id: '' } })).toMatchObject({ record: { external_id: 'populi:123', affiliation: 'STUDENT' } })
  })
  it('leaves out deceased, private and unreachable people', () => {
    expect(rosterRecord({ ...p, status: 'deceased' })).toEqual({ skip: 'deceased', externalId: '20190042' })
    expect(rosterRecord({ ...p, deceased_date: '2024-02-01' })).toMatchObject({ skip: 'deceased' })
    expect(rosterRecord({ ...p, private_profile: true })).toMatchObject({ skip: 'private' })
    expect(rosterRecord({ ...p, report_data: { ...p.report_data, contact_primary_email: null } })).toMatchObject({ skip: 'no_email' })
  })
})
