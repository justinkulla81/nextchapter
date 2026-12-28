import { describe, expect, it } from 'vitest'
import { parseBenefits, readProfileInput, shownProfile, type MemberProfile } from './member-profile-rules'

const form = (v: Record<string, string>) => ({ get: (k: string) => v[k] ?? null })

describe('parseBenefits', () => {
  it('takes one per line, or commas on one line, and drops bullets and duplicates', () => {
    expect(parseBenefits('- Health insurance\n• 401(k) match\n\nhealth insurance\n')).toEqual(['Health insurance', '401(k) match'])
    expect(parseBenefits('Hybrid work, Tuition help ,  ')).toEqual(['Hybrid work', 'Tuition help'])
    expect(parseBenefits(null)).toEqual([])
  })
})

describe('readProfileInput', () => {
  it('tidies a good form', () => {
    const r = readProfileInput(form({ about: '  We make  appliances. ', whyWorkHere: 'Big team', benefits: 'Health\nPension', logoUrl: 'https://x.com/logo.png', considersRelocation: 'on', published: 'on' }))
    expect(r).toEqual({ ok: true, value: { about: 'We make appliances.', whyWorkHere: 'Big team', benefits: ['Health', 'Pension'], logoUrl: 'https://x.com/logo.png', considersRelocation: true, published: true } })
  })

  it('says what to fix', () => {
    expect(readProfileInput(form({ about: 'x'.repeat(401) }))).toMatchObject({ ok: false, error: expect.stringContaining('Keep it to 400') })
    expect(readProfileInput(form({ about: 'a', logoUrl: 'http://x.com/a.png' }))).toMatchObject({ ok: false, error: expect.stringContaining('https://') })
    expect(readProfileInput(form({ published: 'on' }))).toMatchObject({ ok: false, error: expect.stringContaining('before you publish') })
    expect(readProfileInput(form({ benefits: Array.from({ length: 13 }, (_, i) => `b${i}`).join('\n') }))).toMatchObject({ ok: false })
  })
})

describe('shownProfile', () => {
  const p: MemberProfile = { memberCompanyId: 'm', institutionId: 'i', companyId: 'c', logoUrl: null, about: 'We build', whyWorkHere: null, benefits: [], considersRelocation: false, published: true, updatedAt: null }
  it('shows a published profile with something to say', () => {
    expect(shownProfile(p)).toBe(p)
    expect(shownProfile({ ...p, published: false })).toBeNull()
    expect(shownProfile({ ...p, about: null })).toBeNull()
    expect(shownProfile(null)).toBeNull()
  })
})
