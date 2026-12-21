import { describe, expect, it } from 'vitest'
import {
  DIGEST_MAX, digestList, displayName, dossierLinkOpen, flagDigestOn, followUpMailto, followUpNote, needsNudge, needsSeenLine, sameCompany,
  shouldOffer, showSeenOnHome, takesFlags, weeklyNoticed, type FlagState,
} from './rules'

const DAY = 86_400_000
const now = new Date('2026-12-21T12:00:00Z')
const ago = (d: number) => new Date(now.getTime() - d * DAY)
const flag = (f: Partial<FlagState> = {}): FlagState => ({ consentAt: ago(8), declinedAt: null, withdrawnAt: null, seenAt: null, seenToldAt: null, nudgeSentAt: null, ...f })

describe('Tell me when someone from the board applies', () => {
  it('is on by default for Hiring and Enterprise, off for the rest; a stored choice wins', () => {
    expect(flagDigestOn('FREE', null)).toBe(false)
    expect(flagDigestOn('HIRING', null)).toBe(true)
    expect(flagDigestOn('ENTERPRISE', undefined)).toBe(true)
    expect(flagDigestOn('OUTPLACEMENT', undefined)).toBe(false)
    expect(flagDigestOn('FREE', true)).toBe(true)
    expect(flagDigestOn('HIRING', false)).toBe(false)
  })
  it('needs a hiring login as well as the setting', () => {
    expect(takesFlags({ employerProfileId: null, plan: 'HIRING', flagDigest: true })).toBe(false)
    expect(takesFlags({ employerProfileId: 'ep1', plan: 'HIRING', flagDigest: null })).toBe(true)
    expect(takesFlags({ employerProfileId: 'ep1', plan: 'FREE', flagDigest: null })).toBe(false)
  })
})

describe('matching a board job to a member company', () => {
  it('ignores case, punctuation and corporate suffixes, never matches empty', () => {
    expect(sameCompany('Riverbend Health, Inc.', 'riverbend health')).toBe(true)
    expect(sameCompany('Riverbend Health', 'Riverbend Hospital')).toBe(false)
    expect(sameCompany('', 'x')).toBe(false)
    expect(sameCompany(null, 'x')).toBe(false)
  })
})

describe('timing', () => {
  it('offers within two weeks of the Yes, once', () => {
    expect(shouldOffer({ answeredAt: ago(3), decided: false }, now)).toBe(true)
    expect(shouldOffer({ answeredAt: ago(15), decided: false }, now)).toBe(false)
    expect(shouldOffer({ answeredAt: ago(1), decided: true }, now)).toBe(false)
    expect(shouldOffer({ answeredAt: null, decided: false }, now)).toBe(false)
  })
  it('nudges 7 days after the flag with no view, once, and never after sharing stopped', () => {
    expect(needsNudge(flag(), now)).toBe(true)
    expect(needsNudge(flag({ consentAt: ago(6) }), now)).toBe(false)
    expect(needsNudge(flag({ seenAt: ago(1) }), now)).toBe(false)
    expect(needsNudge(flag({ nudgeSentAt: ago(1) }), now)).toBe(false)
    expect(needsNudge(flag({ withdrawnAt: ago(1) }), now)).toBe(false)
    expect(needsNudge(flag({ consentAt: null, declinedAt: ago(8) }), now)).toBe(false)
  })
  it('tells the person once that the Dossier was viewed, and shows it on Home for two weeks', () => {
    expect(needsSeenLine(flag({ seenAt: ago(1) }))).toBe(true)
    expect(needsSeenLine(flag({ seenAt: ago(1), seenToldAt: ago(0) }))).toBe(false)
    expect(showSeenOnHome(flag({ seenAt: ago(13) }), now)).toBe(true)
    expect(showSeenOnHome(flag({ seenAt: ago(15) }), now)).toBe(false)
  })
  it('closes the Dossier link when sharing stops or after 90 days', () => {
    expect(dossierLinkOpen(flag(), now)).toBe(true)
    expect(dossierLinkOpen(flag({ withdrawnAt: ago(1) }), now)).toBe(false)
    expect(dossierLinkOpen(flag({ consentAt: ago(91) }), now)).toBe(false)
    expect(dossierLinkOpen(flag({ consentAt: null }), now)).toBe(false)
  })
})

describe('the follow-up note (a template, no AI)', () => {
  const note = followUpNote({ firstName: 'Jordan', lastName: 'Example', jobTitle: 'Financial analyst', companyName: 'Riverbend Health', appliedAt: new Date('2026-12-07T15:00:00Z') })
  it('names the job, the company and the date, and signs with their name', () => {
    expect(note.subject).toBe('Following up on my application: Financial analyst')
    expect(note.body).toContain('Financial analyst role at Riverbend Health on December 7')
    expect(note.body.endsWith('Jordan Example')).toBe(true)
  })
  it('opens in their own mail with no address filled in', () => {
    const m = followUpMailto(note)
    expect(m.startsWith('mailto:?subject=')).toBe(true)
    expect(decodeURIComponent(m)).toContain('Riverbend Health')
  })
})

describe('the employer email list', () => {
  it('lists the oldest first, at most DIGEST_MAX, and counts the rest', () => {
    const items = Array.from({ length: DIGEST_MAX + 3 }, (_, i) => ({ id: `f${i}`, name: 'A', jobTitle: 'J', appliedAt: ago(i) }))
    const { shown, more } = digestList(items)
    expect(shown).toHaveLength(DIGEST_MAX)
    expect(more).toBe(3)
    expect(shown[0].id).toBe(`f${DIGEST_MAX + 2}`)
  })
  it('says "A job seeker" with no name', () => {
    expect(displayName(null, ' ')).toBe('A job seeker')
    expect(displayName('Jordan', null)).toBe('Jordan')
  })
})

describe('the weekly email lines', () => {
  it('adds nothing when there is nothing to say, and at most three viewed lines', () => {
    expect(weeklyNoticed({ prompt: null, seen: [], nudge: null })).toBeNull()
    const seen = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, companyName: 'C', jobTitle: 'J' }))
    expect(weeklyNoticed({ prompt: null, seen, nudge: null })!.seen).toHaveLength(3)
  })
})
