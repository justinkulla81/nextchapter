import { describe, expect, it } from 'vitest'
import { applicantMailto, fromSnapshot, hiredAtFor, parseAddedApplicant, stageCounts } from './applicant-tracker-rules'
import { sampleApplicants } from './applicant-tracker-sample'

describe('applicant tracker rules', () => {
  it('reads only what the applicant sent', () => {
    expect(fromSnapshot({ name: ' Ada Park ', email: 'ada@example.com', summary: 'secret', resume: { id: 'r' } })).toEqual({ name: 'Ada Park', email: 'ada@example.com', phone: null, linkedInUrl: null, location: null })
    expect(fromSnapshot(null).name).toBe('Applicant')
  })
  it('builds a mailto the employer sends themselves', () => {
    const m = applicantMailto({ name: 'Ada Park', email: 'ada@example.com' }, { title: 'Analyst' }, 'Riverbend')!
    expect(m.startsWith('mailto:ada%40example.com?subject=')).toBe(true)
    expect(decodeURIComponent(m)).toContain('Hi Ada,')
    expect(applicantMailto({ name: 'X', email: null }, { title: 'A' }, 'B')).toBeNull()
  })
  it('keeps the hire date while hired and clears it after', () => {
    const d = new Date('2026-12-01')
    expect(hiredAtFor('HIRED', d)).toBe(d)
    expect(hiredAtFor('HIRED', null, d)).toBe(d)
    expect(hiredAtFor('OFFER', d)).toBeNull()
  })
  it('counts every stage', () => {
    const c = stageCounts([{ stage: 'NEW' }, { stage: 'HIRED' }, { stage: 'NEW' }])
    expect(c).toHaveLength(6)
    expect(c[0].count).toBe(2)
    expect(c.find((s) => s.key === 'HIRED')!.count).toBe(1)
  })
  it('checks a person added by hand', () => {
    expect(parseAddedApplicant({ name: '', email: '' })).toEqual({ error: 'Add the person’s name.' })
    expect(parseAddedApplicant({ name: 'Ada', email: 'nope' })).toHaveProperty('error')
    expect(parseAddedApplicant({ name: ' Ada  Park ', email: 'ADA@example.com' })).toEqual({ name: 'Ada Park', email: 'ada@example.com' })
  })
  it('makes sample people on example.com only', () => {
    const rows = sampleApplicants([{ id: 'j', title: 'T', location: null, status: 'approved', createdAt: new Date() }])
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.email?.endsWith('@example.com'))).toBe(true)
  })
})
