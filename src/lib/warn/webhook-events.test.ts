import { describe, expect, it } from 'vitest'
import { EMPLOYER_EVENTS, ORG_EVENTS, cleanEvents, eventBody, sampleItem, storedEvents, stripPersonal, WEBHOOK_EVENTS } from './webhook-events'

describe('webhook event types', () => {
  it('keeps the layoff event name existing receivers check', () => {
    expect(WEBHOOK_EVENTS.find((e) => e.key === 'layoff')!.header).toBe('warn.notices.created')
  })
  it('splits organization and employer events', () => {
    expect(ORG_EVENTS.map((e) => e.key)).toEqual(['layoff', 'member_signed_up', 'intro_requested', 'move_confirmed'])
    expect(EMPLOYER_EVENTS.map((e) => e.key)).toEqual(['applicant_flagged'])
  })
  it('says plainly what each event sends', () => {
    for (const e of WEBHOOK_EVENTS) {
      expect(e.sends.length).toBeGreaterThan(20)
      expect(e.fields.length).toBeGreaterThan(0)
    }
  })
  it('keeps a form to the events its audience may pick', () => {
    expect(cleanEvents(['layoff', 'applicant_flagged', 'nope', 'move_confirmed'], 'org')).toEqual(['layoff', 'move_confirmed'])
    expect(cleanEvents(['layoff', 'applicant_flagged'], 'employer')).toEqual(['applicant_flagged'])
  })
  it('reads an old webhook with no events stored as layoffs only', () => {
    expect(storedEvents([], 'org')).toEqual(['layoff'])
    expect(storedEvents(null, 'employer')).toEqual(['applicant_flagged'])
  })
})

describe('privacy: no names unless that person consented to that recipient', () => {
  it('organization samples carry no name or email', () => {
    for (const e of ORG_EVENTS) {
      const keys = Object.keys(sampleItem(e.key))
      expect(keys.some((k) => /name|email/i.test(k))).toBe(false)
    }
  })
  it('strips a name, email or phone from an organization item, keeping the employer', () => {
    expect(stripPersonal({ memberId: 'm1', firstName: 'A', email: 'a@example.com', phone: '1', employer: 'Example Co' })).toEqual({ memberId: 'm1', employer: 'Example Co' })
  })
  it('the employer event carries the name the person shared with that company', () => {
    expect(sampleItem('applicant_flagged')).toHaveProperty('name')
  })
  it('a body names its event and counts its items', () => {
    const b = JSON.parse(eventBody('member_signed_up', 'sub1', [{ memberId: 'm1' }], new Date('2026-12-21T00:00:00Z')))
    expect(b).toMatchObject({ event: 'member.signed_up', type: 'member_signed_up', subscriptionId: 'sub1', count: 1 })
  })
})
