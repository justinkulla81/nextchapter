import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { applyRosterFacts, MAX_ROSTER_PER_SEND, parseRosterList, STATUS_LABEL } from '@/lib/workforce/bulk-invite'
import { PERSON_PRESETS, personPreset } from '@/lib/workforce/access-presets'
import {
  canOnboardRoster,
  milestoneReached,
  nextReminderAt,
  notStarted,
  presetCanOnboardRoster,
  progressCounts,
  rapidOf,
  rapidPrefill,
  reminderDue,
  shareableSummary,
  type ProgressPerson,
  type RapidContext,
} from '@/lib/workforce/rapid-onboarding-shared'
import { reportCountText } from '@/lib/privacy/reporting'
import { whereYouAreWrites } from '@/lib/onboarding/answers'
import { parseArrivedFrom } from '@/lib/onboarding/arrived-from'
import { rapidFeedText } from '@/lib/workforce/rapid-feed-hook'

const facts = (over: Partial<Parameters<typeof applyRosterFacts>[1]> = {}) => ({ suppressed: new Set<string>(), invited: new Set<string>(), joined: new Set<string>(), room: null, ...over })

describe('roster parsing and skip reasons', () => {
  it('reads a CSV with a header: name, email, optional title', () => {
    const rows = parseRosterList('Name,Email,Title\nJordan Lee,Jordan.Lee@example.com,Account manager\nSam Ortiz,sam@example.com,')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ line: 2, name: 'Jordan Lee', firstName: 'Jordan', lastName: 'Lee', email: 'jordan.lee@example.com', title: 'Account manager', status: 'ok' })
    expect(rows[1]).toMatchObject({ title: null, status: 'ok' })
  })

  it('reads first and last name columns and a pasted list with no header', () => {
    expect(parseRosterList('first name,last name,email\nAvery,Brooks,avery@example.com')[0]).toMatchObject({ name: 'Avery Brooks', firstName: 'Avery', lastName: 'Brooks' })
    const pasted = parseRosterList('Riley Chen <riley@example.com>, Data analyst\nmorgan@example.com')
    expect(pasted[0]).toMatchObject({ name: 'Riley Chen', email: 'riley@example.com', title: 'Data analyst', status: 'ok' })
    expect(pasted[1]).toMatchObject({ email: 'morgan@example.com', name: null, status: 'ok' })
  })

  it('reads a list pasted from a spreadsheet (tabs)', () => {
    expect(parseRosterList('Casey Nguyen\tcasey@example.com\tBuyer')[0]).toMatchObject({ name: 'Casey Nguyen', email: 'casey@example.com', title: 'Buyer' })
  })

  it('says why each skipped row is skipped', () => {
    const rows = parseRosterList('name,email\nNo Email,\nDup One,dup@example.com\nDup Two,DUP@example.com\nFront Desk,hr@example.com\nBad,not-an-email')
    expect(rows.map((r) => r.status)).toEqual(['invalid_email', 'ok', 'duplicate', 'role_mailbox', 'invalid_email'])
    for (const r of rows) expect(STATUS_LABEL[r.status]).toBeTruthy()
  })

  it('never invites a generic mailbox (info@, careers@, hr@)', () => {
    for (const e of ['info@example.com', 'careers@example.com', 'hr@example.com']) expect(parseRosterList(`Someone,${e}`)[0].status).toBe('role_mailbox')
  })

  it('caps a send at 500', () => expect(MAX_ROSTER_PER_SEND).toBe(500))
})

describe('server checks: suppression, already invited or joined, room', () => {
  const rows = parseRosterList('a@example.com\nb@example.com\nc@example.com\nd@example.com\ne@example.com')

  it('skips anyone in MailingSuppression or unsubscribed', () => {
    const out = applyRosterFacts(rows, facts({ suppressed: new Set(['b@example.com']) }))
    expect(out[1].status).toBe('suppressed')
    expect(STATUS_LABEL.suppressed).toMatch(/unsubscribed|bounced/)
  })

  it('skips people already invited to the offer, or already joined', () => {
    const out = applyRosterFacts(rows, facts({ invited: new Set(['a@example.com']), joined: new Set(['c@example.com']) }))
    expect(out.map((r) => r.status)).toEqual(['already_invited', 'ok', 'already_joined', 'ok', 'ok'])
  })

  it('suppression wins over every other check', () => {
    const out = applyRosterFacts(rows, facts({ suppressed: new Set(['a@example.com']), invited: new Set(['a@example.com']) }))
    expect(out[0].status).toBe('suppressed')
  })

  it('skips rows past the seats left, in list order, without cutting them from the preview', () => {
    const out = applyRosterFacts(rows, facts({ room: 2, invited: new Set(['a@example.com']) }))
    expect(out.map((r) => r.status)).toEqual(['already_invited', 'ok', 'ok', 'no_seats', 'no_seats'])
  })

  it('leaves rows the parser already skipped alone', () => {
    const out = applyRosterFacts(parseRosterList('hr@example.com'), facts({ suppressed: new Set(['hr@example.com']) }))
    expect(out[0].status).toBe('role_mailbox')
  })
})

describe('reminder throttle: one per person per 7 days', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  it('is due with no email yet, or 7 days after the last', () => {
    expect(reminderDue(null, now)).toBe(true)
    expect(reminderDue(new Date('2026-12-14T12:00:00Z'), now)).toBe(true)
  })
  it('waits inside 7 days, and says when the next may go', () => {
    const last = new Date('2026-12-15T12:00:00Z')
    expect(reminderDue(last, now)).toBe(false)
    expect(nextReminderAt(last)?.toISOString()).toBe('2026-12-22T12:00:00.000Z')
  })
  it('the server applies the throttle to every reminder it sends', () => {
    const src = readFileSync('src/lib/workforce/rapid-onboarding.ts', 'utf8')
    expect(src).toMatch(/reminderDue\(p\.outreachSends\[0\]\?\.sentAt/)
  })
})

describe('pre-fill: the layoff is never retyped', () => {
  const ctx: RapidContext = {
    rapidResponseId: 'rr1',
    institutionId: 'inst1',
    slug: 'one-louisville',
    orgName: 'One Louisville',
    employer: 'Northwind Logistics',
    warnNoticeId: 'warn1',
    noticeDate: new Date('2026-11-01T00:00:00Z'),
    effectiveDate: new Date('2026-12-15T00:00:00Z'),
    state: 'ky',
    county: 'Jefferson County',
  }
  const now = new Date('2026-12-21T00:00:00Z')

  it('answers "Where you are" as laid off, with the last day worked from the notice', () => {
    const p = rapidPrefill(ctx, now)
    expect(p.situation).toBe('just_laid_off')
    expect(p.answers.lastDayWorked).toBe('2026-12-15')
    const writes = whereYouAreWrites('LAID_OFF', p.answers, now)
    expect(writes.profile.lastJobEndedAt?.toISOString().slice(0, 10)).toBe('2026-12-15')
    expect(writes.details.startTiming).toBe('now')
  })

  it('leaves the last day blank when the layoff is still ahead', () => {
    expect(rapidPrefill({ ...ctx, effectiveDate: new Date('2027-01-31T00:00:00Z') }, now).answers.lastDayWorked).toBeUndefined()
  })

  it('keeps the employer, notice and place, and the Where step reads the place back', () => {
    const p = rapidPrefill(ctx, now)
    expect(rapidOf(p.details)).toEqual({ id: 'rr1', institutionId: 'inst1', employer: 'Northwind Logistics', slug: 'one-louisville' })
    const arrived = p.details.arrivedFrom as { state: string; area: string; situation: string }
    expect(parseArrivedFrom({ st: arrived.state, area: arrived.area, situation: arrived.situation })).toMatchObject({ state: 'KY', area: 'Jefferson County', situation: 'just_laid_off' })
    expect(p.profile.currentState).toBe('KY')
  })

  it('writes no place when the state is unknown', () => {
    const p = rapidPrefill({ ...ctx, state: null }, now)
    expect(p.details.arrivedFrom).toBeUndefined()
    expect(p.profile).toEqual({})
  })
})

describe('access by preset', () => {
  it('the "Rapid response team" preset can create an offer and onboard a roster', () => {
    expect(personPreset('rapid_response')?.label).toBe('Rapid response team')
    expect(presetCanOnboardRoster('rapid_response')).toBe(true)
    expect(canOnboardRoster(new Set(['EMPLOYER_RELATIONS']))).toBe(true)
  })
  it('full colleagues and administrators can; view-only seats and state agencies cannot', () => {
    expect(presetCanOnboardRoster('colleague_full')).toBe(true)
    expect(presetCanOnboardRoster('administrator')).toBe(true)
    expect(presetCanOnboardRoster('colleague_view')).toBe(false)
    expect(presetCanOnboardRoster('state_agency')).toBe(false)
    expect(canOnboardRoster(new Set(['VIEWER', 'VIEWER:hub']))).toBe(false)
  })
  it('a read-only session cannot, whatever its role', () => expect(canOnboardRoster(new Set(['INSTITUTION_ADMIN']), true)).toBe(false))
  it('every preset is decided', () => {
    for (const p of PERSON_PRESETS) expect(typeof presetCanOnboardRoster(p.key)).toBe('boolean')
  })
  it('creating a rapid response checks the same roles', () => {
    const src = readFileSync('src/app/i/[slug]/(portal)/lifecycle-actions.ts', 'utf8')
    expect(src).toMatch(/return staff\(slug, ws, ROSTER_ROLES\)/)
  })
})

describe('progress and the shareable summary', () => {
  const base: ProgressPerson = { memberId: 'x', name: 'X', email: 'x@example.com', title: null, invitedAt: new Date(), openedAt: null, lastEmailAt: new Date(), signedUp: false, sharesSearch: false, resume: false, plan: false, applied: false, hired: false, suppressed: false }
  const people: ProgressPerson[] = [
    base,
    { ...base, memberId: 'b', openedAt: new Date() },
    { ...base, memberId: 'c', openedAt: new Date(), signedUp: true, sharesSearch: true, resume: true, plan: true, applied: true },
    { ...base, memberId: 'd', signedUp: true, hired: true },
    { ...base, memberId: 'e', suppressed: true },
  ]
  it('counts each step, a later step counting toward the earlier ones', () => {
    expect(progressCounts(people)).toEqual({ invited: 5, opened: 3, signedUp: 2, resume: 2, plan: 2, applied: 2, hired: 1 })
  })
  it('reminds only people invited who have not started and are not unsubscribed', () => {
    expect(notStarted(people).map((p) => p.memberId)).toEqual(['x', 'b'])
  })
  it('holds back any count under 10 outside staff, and names no one', () => {
    const text = shareableSummary('Northwind Logistics', progressCounts(people), (n) => reportCountText(n))
    expect(text).toContain('Invited: Fewer than 10')
    expect(text).not.toMatch(/example\.com|X\b/)
    expect(shareableSummary('N', { invited: 40, opened: 30, signedUp: 12, resume: 0, plan: 0, applied: 0, hired: 3 }, (n) => reportCountText(n))).toContain('Signed up: 12')
  })
})

describe('org feed milestones', () => {
  it('fires on the first sign-up, then 10, 25 and 50 onboarded, once each', () => {
    expect(milestoneReached('signed_up', 0, 1)).toBe(1)
    expect(milestoneReached('signed_up', 1, 2)).toBeNull()
    expect(milestoneReached('onboarded', 9, 10)).toBe(10)
    expect(milestoneReached('onboarded', 10, 11)).toBeNull()
    expect(milestoneReached('onboarded', 24, 25)).toBe(25)
    expect(milestoneReached('onboarded', 49, 50)).toBe(50)
    expect(milestoneReached('onboarded', 50, 51)).toBeNull()
  })
  it('reads as a feed line', () => {
    expect(rapidFeedText({ kind: 'rapid_onboarded_milestone', institutionId: 'i', rapidResponseId: 'r', employer: 'Northwind', count: 25 })).toBe('25 people from the Northwind layoff are onboarded.')
  })
})

describe('the rules the send keeps', () => {
  const src = readFileSync('src/lib/workforce/rapid-onboarding.ts', 'utf8')
  it('sends through the organization sender, never a member’s Google account', () => {
    expect(src).toMatch(/sendCampaign\(/)
    expect(src).not.toMatch(/gmail|googleapis/i)
  })
  it('checks MailingSuppression before the preview, the send, the sign-up link and reminders', () => {
    expect(src.match(/mailingSuppression\.findMany/g)?.length).toBeGreaterThanOrEqual(2)
  })
  it('reads one offer’s people, bounded', () => {
    expect(src).toMatch(/where: \{ institutionId, rapidResponseId: id \},[\s\S]{0,80}take: MAX_PEOPLE/)
  })
})
