import { describe, expect, it } from 'vitest'
import {
  buildMoverInterestRow, countsAsOpen, detectRelocationMention, isFirstDigestOfMonth, isSettableTag, moveWindow, moverReportDraft, moverReportMonth, moversFirst,
  pledgeBadge, pledgeByLine, pledgeInviteDraft, pledgeReferralDraft, pledgeState, pledgeStep, pledgeText, primaryTag, relocationFeedItem,
  relocatorsFirst, settableTagOf, tagLabel, tagWhy, type MoverActivity,
} from '@/lib/workforce/relocation-network'
import { cleanPublicQuery } from '@/lib/jobs/public-board'

describe('detectRelocationMention: true positives', () => {
  it.each([
    'We offer a competitive salary. Relocation assistance is available for the right candidate.',
    'Benefits include 401(k), PTO and a relocation package.',
    'Relocation available.',
    'Relocation is offered for this position.',
    'We provide relocation for candidates moving to Louisville.',
    'This role includes relocation support and a signing bonus.',
    '<li>Generous relocation assistance</li>',
    'Relocation may be provided depending on location.',
  ])('finds it in: %s', (text) => {
    expect(detectRelocationMention(text)).not.toBeNull()
  })
})

describe('detectRelocationMention: false positives it must refuse', () => {
  it.each([
    'No relocation assistance is available for this role.',
    'Relocation assistance is not available.',
    'This position is not eligible for relocation assistance.',
    'We do not offer relocation.',
    'Relocation package: none. Candidates must live within 50 miles.',
    'Relocation is not provided; local candidates only.',
    'Join our team as a Relocation Consultant helping clients move across the country.',
    'You will coordinate relocation services company vendors and relocation assistance coordinator duties.',
    'Our office relocated to a new building in 2024.',
    'Must be willing to travel. Remote within the US.',
    '',
  ])('refuses: %s', (text) => {
    expect(detectRelocationMention(text)).toBeNull()
  })

  it('a negation in another sentence does not cancel a real offer', () => {
    expect(detectRelocationMention('This is not a remote job. Relocation assistance available.')).not.toBeNull()
  })

  it('handles null and undefined', () => {
    expect(detectRelocationMention(null)).toBeNull()
    expect(detectRelocationMention(undefined)).toBeNull()
  })
})

describe('job tags', () => {
  it('labels say who set them; the detected one says it is from the posting, not the employer', () => {
    expect(tagLabel({ tag: 'open_to_relocators', moveWithinMonths: null })).toBe('Open to relocators')
    expect(tagLabel({ tag: 'remote_then_move', moveWithinMonths: 3 })).toBe('Remote, then move within 3 months')
    expect(tagLabel({ tag: 'assistance_mentioned', moveWithinMonths: null })).toBe('Relocation assistance mentioned')
    expect(tagWhy({ tag: 'assistance_mentioned', source: 'detected', moveWithinMonths: null })).toMatch(/Found in the posting text\. The employer has not confirmed it\./)
    expect(tagWhy({ tag: 'open_to_relocators', source: 'staff', moveWithinMonths: null }, 'One Louisville')).toMatch(/^One Louisville, for the employer,/)
    expect(tagWhy({ tag: 'open_to_relocators', source: 'employer', moveWithinMonths: null })).toMatch(/^The employer marked/)
  })

  it('the employer’s word shows before the posting text', () => {
    expect(primaryTag([{ tag: 'assistance_mentioned' as const }, { tag: 'remote_then_move' as const }])?.tag).toBe('remote_then_move')
    expect(primaryTag([])).toBeNull()
  })

  it('only the two employer tags can be set; the detector tag cannot', () => {
    expect(isSettableTag('open_to_relocators')).toBe(true)
    expect(isSettableTag('remote_then_move')).toBe(true)
    expect(isSettableTag('assistance_mentioned')).toBe(false)
    expect(settableTagOf([{ tag: 'assistance_mentioned', moveWithinMonths: null }])).toBeNull()
    expect(settableTagOf([{ tag: 'remote_then_move', moveWithinMonths: 4 }])).toEqual({ tag: 'remote_then_move', months: 4 })
  })

  it('the move window is 1 to 24 whole months, 6 when empty', () => {
    expect(moveWindow('')).toBe(6)
    expect(moveWindow('12')).toBe(12)
    expect(moveWindow('0')).toBeNull()
    expect(moveWindow('25')).toBeNull()
    expect(moveWindow('2.5')).toBeNull()
  })

  it('a pledged employer’s jobs count for the filter without a tag', () => {
    expect(countsAsOpen([], true)).toBe(true)
    expect(countsAsOpen([], false)).toBe(false)
  })

  it('the board filter is off unless reloc=1, and the query is unchanged when off', () => {
    expect(cleanPublicQuery({ q: 'analyst' })).toEqual({ q: 'analyst', loc: '', remote: false })
    expect(cleanPublicQuery({ q: 'analyst', reloc: '1' }).relocators).toBe(true)
    expect(cleanPublicQuery({ q: 'analyst', reloc: 'yes' }).relocators).toBeUndefined()
  })
})

describe('the employer pledge', () => {
  it('is the one factual sentence and its badge, nothing more', () => {
    expect(pledgeText('the Louisville area')).toBe('We consider candidates relocating to the Louisville area.')
    expect(pledgeBadge('the Louisville area')).toBe('Considers candidates relocating to the Louisville area')
  })

  it('says who gave it: the employer, or staff on its behalf', () => {
    const at = new Date('2026-12-21T12:00:00Z')
    expect(pledgeByLine({ recordedByRole: 'employer', recordedBy: 'hr.lead@acme.example', pledgedAt: at }, 'One Louisville')).toBe('Given by the employer (hr.lead@acme.example), Dec 21, 2026')
    expect(pledgeByLine({ recordedByRole: 'staff', recordedBy: 'kelly@onelouisville.example', pledgedAt: at }, 'One Louisville')).toBe('Recorded by One Louisville staff (kelly@onelouisville.example) for the employer, Dec 21, 2026')
  })

  it('stands until taken back; an invitation alone is not a pledge', () => {
    const d = new Date()
    expect(pledgeState({ pledgedAt: d, withdrawnAt: null, invitedAt: null })).toBe('pledged')
    expect(pledgeState({ pledgedAt: d, withdrawnAt: d, invitedAt: d })).toBe('invited')
    expect(pledgeState({ pledgedAt: null, withdrawnAt: null, invitedAt: d })).toBe('invited')
    expect(pledgeState(null)).toBe('none')
  })

  it('is a setup step that is done when the pledge stands', () => {
    expect(pledgeStep.key).toBe('relocation_pledge')
    expect(pledgeStep.done({ pledged: true })).toBe(true)
    expect(pledgeStep.done({ pledged: false })).toBe(false)
  })

  it('the invitation and the referral name the organization and carry the link', () => {
    const inv = pledgeInviteDraft({ orgName: 'One Louisville', companyName: 'Acme', contactName: 'Pat Doe', areaLabel: 'the Louisville area', portalUrl: 'https://x.example/i/one', senderName: null })
    expect(inv.body).toMatch(/^Hi Pat,/)
    expect(inv.body).toContain('https://x.example/i/one')
    expect(inv.body).toContain(pledgeBadge('the Louisville area'))
    const ref = pledgeReferralDraft({ orgName: 'One Louisville', fromCompany: 'Acme', areaLabel: 'the Louisville area', joinUrl: 'https://x.example/i/one/recruit?ref=pledge' })
    expect(ref.body).toContain('One Louisville')
    expect(ref.body).toContain('ref=pledge')
  })

  it('the feed line says who did it', () => {
    expect(relocationFeedItem({ kind: 'pledge', institutionId: 'i', memberCompanyId: 'c', companyName: 'Acme', by: 'employer' }).title).toBe('Acme now considers relocators')
    expect(relocationFeedItem({ kind: 'job_tagged', institutionId: 'i', postingId: 'p', title: 'Analyst', companyName: 'Acme', tag: 'open_to_relocators', by: 'staff' }).title).toBe('Acme: Analyst is open to relocators')
  })
})

describe('ordering: movers first, consent first', () => {
  const rows = [{ memberId: 'a' }, { memberId: 'b' }, { memberId: 'c' }, { memberId: 'd' }]

  it('puts committed movers, then those considering, then the rest, keeping the order within each', () => {
    const intents = new Map([['c', 'yes' as const], ['b', 'maybe' as const], ['d', 'yes' as const]])
    expect(moversFirst(rows, intents).map((r) => r.memberId)).toEqual(['c', 'd', 'b', 'a'])
  })

  it('never adds anyone: a mover who did not share their profile stays out', () => {
    // 'z' plans to move but is not in the shared rows the consent view returned.
    const intents = new Map([['z', 'yes' as const], ['a', 'no' as const]])
    const out = moversFirst(rows, intents)
    expect(out.map((r) => r.memberId)).toEqual(['a', 'b', 'c', 'd'])
    expect(out.some((r) => r.memberId === 'z')).toBe(false)
    expect(out).toHaveLength(rows.length)
  })

  it('a member’s job list puts open jobs first only for a mover', () => {
    const jobs = [{ id: '1' }, { id: '2' }, { id: '3' }]
    expect(relocatorsFirst(jobs, new Set(['3']), true).map((j) => j.id)).toEqual(['3', '1', '2'])
    expect(relocatorsFirst(jobs, new Set(['3']), false).map((j) => j.id)).toEqual(['1', '2', '3'])
  })
})

describe('the mover-interest report: privacy threshold 10', () => {
  const company = { id: 'mc1', name: 'Acme' }
  const name = (k: string) => ({ '31140': 'Louisville', '16980': 'Chicago', '19100': 'Dallas' })[k] ?? k
  const act = (n: number, market: string, opts: Partial<MoverActivity> = {}, prefix = market): MoverActivity[] =>
    Array.from({ length: n }, (_, i) => ({ candidateId: `${prefix}-${i}`, market, opened: true, saved: false, applied: false, ...opts }))

  it('withholds every count under 10 and shows no markets until the total can be shown', () => {
    const r = buildMoverInterestRow(company, act(7, '16980', { saved: true }), name)
    expect(r.people.text).toBe('Fewer than 10')
    expect(r.people.value).toBeNull()
    expect(r.saved.text).toBe('Fewer than 10')
    expect(r.markets).toEqual([])
  })

  it('shows counts of 10 and more, zero as zero, and folds small markets so none is worked out', () => {
    const rows = [...act(12, '16980'), ...act(10, '19100', { applied: true }), ...act(3, 'OTHER')]
    const r = buildMoverInterestRow(company, rows, name)
    expect(r.people.text).toBe('25')
    expect(r.opened.text).toBe('25')
    expect(r.applied.text).toBe('10')
    expect(r.saved.text).toBe('0')
    // "Other markets" (3) is withheld, and so is the next smallest (Dallas, 10), so 3 cannot be found from 25 - 12 - 10.
    expect(r.markets.map((m) => [m.name, m.cell.text])).toEqual([
      ['Chicago', '12'],
      ['Dallas', 'Fewer than 10'],
      ['Other markets', 'Fewer than 10'],
    ])
  })

  it('counts a person once though they opened, saved and applied', () => {
    const one: MoverActivity[] = Array.from({ length: 10 }, (_, i) => [
      { candidateId: `p${i}`, market: '16980', opened: true, saved: false, applied: false },
      { candidateId: `p${i}`, market: '16980', opened: false, saved: true, applied: false },
      { candidateId: `p${i}`, market: '16980', opened: false, saved: false, applied: true },
    ]).flat()
    const r = buildMoverInterestRow(company, one, name)
    expect(r.people.text).toBe('10')
    expect(r.saved.text).toBe('10')
    expect(r.applied.text).toBe('10')
  })

  it('the email has counts only, never a person', () => {
    const r = buildMoverInterestRow(company, act(11, '16980'), name)
    const d = moverReportDraft({ orgName: 'One Louisville', areaLabel: 'the Louisville area', monthLabel: 'November 2026', row: r, contactName: null })
    expect(d.body).toContain('Relocators who looked at your jobs: 11')
    expect(d.body).not.toMatch(/16980-/)
  })

  it('is sent only when some mover looked, without giving the small count away', () => {
    expect(buildMoverInterestRow(company, [], name).active).toBe(false)
    const few = buildMoverInterestRow(company, act(2, '16980'), name)
    expect(few.active).toBe(true)
    expect(few.people.text).toBe('Fewer than 10')
  })

  it('rides on the first Tuesday digest of the month (day 1 to 7)', () => {
    expect(isFirstDigestOfMonth(new Date('2027-01-05T13:00:00Z'))).toBe(true)
    expect(isFirstDigestOfMonth(new Date('2026-12-01T13:00:00Z'))).toBe(true)
    expect(isFirstDigestOfMonth(new Date('2026-12-08T13:00:00Z'))).toBe(false)
  })

  it('the monthly email says how to stop it', () => {
    const d = moverReportDraft({ orgName: 'One Louisville', areaLabel: 'the Louisville area', monthLabel: 'November 2026', row: buildMoverInterestRow(company, act(3, '16980'), name), contactName: 'Ana Ruiz' })
    expect(d.body).toContain('Reply to this email to stop these monthly reports.')
  })

  it('a Free employer\'s note adds the count of people who share and where to see who (owner, 2026-12-21)', () => {
    const r = buildMoverInterestRow(company, act(11, '16980'), name)
    const plain = moverReportDraft({ orgName: 'One Louisville', areaLabel: 'the Louisville area', monthLabel: 'November 2026', row: r, contactName: null })
    expect(plain.body).not.toContain('Hiring')
    const d = moverReportDraft({
      orgName: 'One Louisville', areaLabel: 'the Louisville area', monthLabel: 'November 2026', row: r, contactName: null,
      talent: { line: '24 people chose to share their Dossier (their candidate profile) with hiring companies, 11 of them moving to the Louisville area.', planLabel: 'Hiring', portalUrl: 'https://example.com/i/x/employer/plan' },
    })
    expect(d.body).toContain('24 people chose to share')
    expect(d.body).toContain('On Hiring you see the people who share their Dossier with hiring companies')
    expect(d.body.match(/their candidate profile/g)).toHaveLength(1)
    expect(d.body).toContain('https://example.com/i/x/employer/plan')
  })

  it('covers the last full calendar month', () => {
    const m = moverReportMonth(new Date('2026-12-21T10:00:00Z'))
    expect(m.key).toBe('2026-11')
    expect(m.from.toISOString()).toBe('2026-11-01T00:00:00.000Z')
    expect(m.to.toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })
})
