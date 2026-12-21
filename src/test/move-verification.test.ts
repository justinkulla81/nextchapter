import { beforeAll, describe, expect, it } from 'vitest'
import {
  EMPLOYER_LINK_PURPOSE, MOVER_LINK_PURPOSE, RESEND_PREFIX, addressInRegion, employerResendBlock, cleanStartMonth, cleanZip, countMoves, employerAskBlock, employerEmail, isRecruited,
  livesInRegion, moveLines, moveSettingsFrom, moverEmail, moverStatus, stepsToSchedule, stopReason, zipState,
  type MoveRegion, type MoverRow,
} from '@/lib/workforce/move-verification'
import { signLink, verifyLink } from '@/lib/email/signed-links'
import { isMoverStaff } from '@/lib/workforce/move-staff'
import { buildGrantReport, csvRows, halfPeriod, moveSection, type MoversReport } from '@/lib/workforce/edo-reports'
import type { AccessToken } from '@/lib/higher-ed/workspaces'

const DAY = 86_400_000
const NOW = new Date('2026-12-21T12:00:00Z')
const ago = (d: number) => new Date(NOW.getTime() - d * DAY)

const REGION: MoveRegion = {
  name: 'Greater Louisville',
  states: ['KY', 'IN'],
  counties: [
    { state: 'KY', key: 'jefferson', name: 'Jefferson County', fips: '21111' },
    { state: 'KY', key: 'oldham', name: 'Oldham County', fips: '21185' },
    { state: 'IN', key: 'clark', name: 'Clark County', fips: '18019' },
  ],
}

let n = 0
function row(p: Partial<MoverRow> = {}): MoverRow {
  return {
    id: `r${++n}`, step: 30, status: 'SENT', dueAt: ago(10), sentAt: ago(10), answeredAt: null, moved: null, job: null, employer: null, memberCompanyId: null,
    startMonth: null, addressInRegion: null, employerConsent: false, employerStatus: null, ...p,
  }
}

describe('scheduling', () => {
  it('creates the steps still fresh after sign-up', () => {
    expect(stepsToSchedule(ago(1), NOW).map((s) => s.step)).toEqual([30, 90, 180])
    // Found at day 45: the 30-day check-in is 15 days old, still inside the 21-day window.
    expect(stepsToSchedule(ago(45), NOW).map((s) => s.step)).toEqual([30, 90, 180])
    // Found at day 60: the 30-day one is stale.
    expect(stepsToSchedule(ago(60), NOW).map((s) => s.step)).toEqual([90, 180])
    expect(stepsToSchedule(ago(250), NOW)).toEqual([])
    expect(stepsToSchedule(ago(1), NOW)[0].dueAt.getTime()).toBe(ago(1).getTime() + 30 * DAY)
  })

  it('only asks people who live outside the region', () => {
    expect(livesInRegion(REGION, { state: 'TX', fips: null })).toBe(false)
    expect(livesInRegion(REGION, { state: 'KY', fips: '21111' })).toBe(true)
    expect(livesInRegion(REGION, { state: 'KY', fips: '21067' })).toBe(false) // Fayette (Lexington)
    expect(livesInRegion(REGION, { state: 'KY', fips: null })).toBeNull() // cannot tell: not asked
    expect(livesInRegion(REGION, { state: null, fips: null })).toBeNull()
  })
})

describe('stop rules', () => {
  it('stops after "Not moving"', () => {
    expect(stopReason({ step: 90, dueAt: ago(0) }, [row({ step: 30, answeredAt: ago(50), moved: 'not_moving' })], NOW)).toBe('not_moving')
  })
  it('stops after two unanswered check-ins', () => {
    const others = [row({ step: 30, sentAt: ago(150) }), row({ step: 90, sentAt: ago(90) })]
    expect(stopReason({ step: 180, dueAt: ago(0) }, others, NOW)).toBe('unanswered')
  })
  it('keeps going after one unanswered, or when an earlier one was answered', () => {
    expect(stopReason({ step: 90, dueAt: ago(0) }, [row({ step: 30, sentAt: ago(60) })], NOW)).toBeNull()
    const answered = [row({ step: 30, sentAt: ago(150), answeredAt: ago(149), moved: 'not_yet' }), row({ step: 90, sentAt: ago(90) })]
    expect(stopReason({ step: 180, dueAt: ago(0) }, answered, NOW)).toBeNull()
  })
  it('skips a check-in that is past the fresh window (a missed run does not send it late)', () => {
    expect(stopReason({ step: 30, dueAt: ago(30) }, [], NOW)).toBe('stale')
  })
})

describe('signed links', () => {
  beforeAll(() => {
    process.env.LINK_SIGNING_SECRET = 'test-secret-for-move-verification'
  })
  it('verifies a check-in link and refuses a tampered one', () => {
    const sig = signLink(MOVER_LINK_PURPOSE, 'abc')
    expect(verifyLink(sig, MOVER_LINK_PURPOSE, 'abc')).toBe(true)
    expect(verifyLink(sig, MOVER_LINK_PURPOSE, 'abd')).toBe(false)
    expect(verifyLink(sig, EMPLOYER_LINK_PURPOSE, 'abc')).toBe(false)
    expect(verifyLink(undefined, MOVER_LINK_PURPOSE, 'abc')).toBe(false)
  })
  it('binds an employer link to the address it was sent to', () => {
    const sig = signLink(EMPLOYER_LINK_PURPOSE, 'abc', 'pat.lee@example.com')
    expect(verifyLink(sig, EMPLOYER_LINK_PURPOSE, 'abc', 'pat.lee@example.com')).toBe(true)
    expect(verifyLink(sig, EMPLOYER_LINK_PURPOSE, 'abc', 'someone.else@example.com')).toBe(false)
  })
})

describe('address confirmation', () => {
  it('reads the state of a ZIP', () => {
    expect(zipState('40202')).toBe('KY')
    expect(zipState('47130')).toBe('IN')
    expect(zipState('20101')).toBe('VA')
    expect(zipState('20001')).toBe('DC')
    expect(zipState('4020')).toBeNull()
    expect(cleanZip(' 40202-1234 ')).toBe('40202')
    expect(cleanZip('abcde')).toBeNull()
  })
  it('confirms a move only with a ZIP in the county’s state and a region county', () => {
    expect(addressInRegion(REGION, { zip: '40202', state: 'KY', county: 'jefferson' })).toBe(true)
    expect(addressInRegion(REGION, { zip: '47130', state: 'IN', county: 'Clark County' })).toBe(true)
    expect(addressInRegion(REGION, { zip: '75201', state: 'KY', county: 'jefferson' })).toBe(false) // a Dallas ZIP
    expect(addressInRegion(REGION, { zip: '40507', state: 'KY', county: 'fayette' })).toBe(false) // outside the region
    expect(addressInRegion(REGION, { zip: null, state: 'KY', county: 'jefferson' })).toBe(false)
  })
  it('keeps a start month only when it is a real month', () => {
    expect(cleanStartMonth('2026-11', NOW)).toBe('2026-11')
    expect(cleanStartMonth('2026-13', NOW)).toBeNull()
    expect(cleanStartMonth('2029-01', NOW)).toBeNull()
  })
})

describe('counting levels', () => {
  const selfOnly = moverStatus([row({ answeredAt: ago(5), moved: 'yes', addressInRegion: false, job: 'region' })])
  const address = moverStatus([row({ answeredAt: ago(5), moved: 'yes', addressInRegion: true, job: 'region' })])
  const confirmed = moverStatus([row({ answeredAt: ago(5), moved: 'yes', addressInRegion: true, job: 'region', employerConsent: true, employerStatus: 'YES', employer: 'Acme' })])
  const refused = moverStatus([row({ answeredAt: ago(5), moved: 'yes', addressInRegion: true, job: 'region', employerStatus: 'NO' })])
  const movedNoJob = moverStatus([row({ answeredAt: ago(5), moved: 'yes', addressInRegion: true, job: 'not_yet' })])

  it('counts each level on its own', () => {
    const c = countMoves([selfOnly, address, confirmed, refused, movedNoJob], 'address_job')
    expect(c).toMatchObject({ movedSelf: 5, movedAddress: 4, hiredSelf: 3, hiredEmployer: 1, recruited: 2 })
  })
  it('follows the organization’s rule for recruited', () => {
    expect(isRecruited(selfOnly, 'self_job')).toBe(true)
    expect(isRecruited(selfOnly, 'address_job')).toBe(false)
    expect(isRecruited(address, 'address_job')).toBe(true)
    expect(isRecruited(address, 'address_employer')).toBe(false)
    expect(isRecruited(confirmed, 'address_employer')).toBe(true)
    expect(isRecruited(refused, 'self_job')).toBe(false) // the employer said no
  })
  it('uses the latest answer when an answer is changed', () => {
    const s = moverStatus([
      row({ step: 30, answeredAt: ago(60), moved: 'not_yet', job: 'not_yet' }),
      row({ step: 90, answeredAt: ago(2), moved: 'yes', addressInRegion: true }),
    ])
    expect(s).toMatchObject({ moved: 'yes', addressConfirmed: true, job: 'not_yet', stage: 'moved' })
  })
  it('defaults to address-confirmed move + a job in the region', () => {
    expect(moveSettingsFrom(null, 'ECONOMIC_DEVELOPMENT')).toEqual({ on: true, recruited: 'address_job' })
    expect(moveSettingsFrom(null, 'WORKFORCE_BOARD').on).toBe(false)
    expect(moveSettingsFrom({ moveVerification: { on: false, recruited: 'self_job' } }, 'CHAMBER')).toEqual({ on: false, recruited: 'self_job' })
    expect(moveSettingsFrom({ moveVerification: { recruited: 'bogus' } }, 'CHAMBER').recruited).toBe('address_job')
  })
})

describe('privacy threshold', () => {
  const counts = { asked: 40, answered: 25, movedSelf: 12, movedAddress: 9, hiredSelf: 10, hiredEmployer: 0, recruited: 7 }
  it('withholds counts under 10 outside staff, and shows zero', () => {
    const lines = Object.fromEntries(moveLines(counts, 'address_job').map((l) => [l.key, l.text]))
    expect(lines).toEqual({ recruited: 'Fewer than 10', movedSelf: '12', movedAddress: 'Fewer than 10', hiredSelf: '10', hiredEmployer: '0' })
  })
  it('shows exact counts in the staff view', () => {
    expect(moveLines(counts, 'address_job', true).find((l) => l.key === 'recruited')!.text).toBe('7')
  })
  it('says when remote workers who moved are in the recruited line', () => {
    expect(moveLines(counts, 'address_job').find((l) => l.key === 'recruited')!.note).not.toMatch(/remote/)
    expect(moveLines({ ...counts, recruitedRemote: 2 }, 'address_job').find((l) => l.key === 'recruited')!.note).toMatch(/Includes remote workers who moved and kept their job/)
  })
  it('puts the levels in the state grant report and its CSV, never one blended number', () => {
    const period = halfPeriod(NOW)
    const r = buildGrantReport([], [], period, halfPeriod(NOW, 1), moveSection(counts, 'address_job'))
    expect(r.lines.find((l) => l.key === 'moves')!.text).toBe('Fewer than 10')
    const csv = csvRows(r, 'grant').filter((x) => x.section === 'Moves and hires')
    expect(csv.map((x) => x.item)).toEqual(expect.arrayContaining(['Moved to the region (self-reported)', 'Moved to the region (address confirmed)', 'Hire confirmed by the employer']))
    expect(csv.every((x) => x.value !== '7' && x.value !== '9')).toBe(true)
    const movers: MoversReport = { period, headline: { label: 'x', value: 'x', why: 'x' }, moves: moveSection(counts, 'address_job') }
    expect(csvRows(movers, 'movers')).toHaveLength(6)
  })
  it('leaves the moves line out before check-ins can be read (a funder sees a line only when it has data)', () => {
    const r = buildGrantReport([], [], halfPeriod(NOW), halfPeriod(NOW, 1))
    expect(r.lines.some((l) => l.key === 'moves')).toBe(false)
    expect(r.lines.some((l) => /not collected/i.test(l.text))).toBe(false)
  })
})

describe('consent gating', () => {
  const base = { job: 'region' as const, employer: 'Acme Logistics', employerConsent: true, employerStatus: null, memberCompanyId: 'mc1' }
  it('allows the ask only with the person’s agreement, a member company and a contact', () => {
    expect(employerAskBlock(base, 'pat.lee@example.com')).toBeNull()
    expect(employerAskBlock({ ...base, employerConsent: false }, 'pat.lee@example.com')).toMatch(/did not agree/)
    expect(employerAskBlock({ ...base, memberCompanyId: null }, 'pat.lee@example.com')).toMatch(/not one of your member companies/)
    expect(employerAskBlock(base, null)).toMatch(/no contact email/)
    expect(employerAskBlock({ ...base, job: 'elsewhere' }, 'pat.lee@example.com')).toMatch(/not reported a job in the region/)
    expect(employerAskBlock({ ...base, employerStatus: 'REQUESTED' }, 'pat.lee@example.com')).toMatch(/Already asked/)
  })
  it('lets staff resend once, while the employer has not answered', () => {
    const r = { ...base, employerResent: false }
    expect(employerResendBlock({ ...r, employerStatus: 'REQUESTED' }, 'pat.lee@example.com')).toBeNull()
    expect(employerResendBlock({ ...r, employerStatus: 'REQUESTED', employerResent: true }, 'pat.lee@example.com')).toMatch(/Already resent once/)
    expect(employerResendBlock({ ...r, employerStatus: 'YES' }, 'pat.lee@example.com')).toMatch(/already answered/)
    expect(employerResendBlock(r, 'pat.lee@example.com')).toBeNull() // the automatic email could not go out: staff can send it
    expect(employerResendBlock({ ...r, employerConsent: false }, 'pat.lee@example.com')).toMatch(/did not agree/)
  })
  it('marks the resend on the row', () => {
    expect(moverStatus([row({ answeredAt: ago(2), job: 'region', employer: 'Acme', employerConsent: true, employerStatus: 'REQUESTED', employerRequestedBy: `${RESEND_PREFIX}pat@org.example.com` })]).employerResent).toBe(true)
    expect(moverStatus([row({ answeredAt: ago(2), job: 'region', employer: 'Acme', employerConsent: true, employerStatus: 'REQUESTED', employerRequestedBy: 'system:auto' })]).employerResent).toBe(false)
  })
  it('a changed answer without the checkbox drops consent (moverStatus reads the latest job row)', () => {
    const s = moverStatus([
      row({ step: 30, answeredAt: ago(40), job: 'region', employer: 'Acme', employerConsent: true }),
      row({ step: 90, answeredAt: ago(1), job: 'region', employer: 'Beta Corp', employerConsent: false }),
    ])
    expect(s.employerConsent).toBe(false)
    expect(s.employer).toBe('Beta Corp')
  })
  it('shows names to the organization’s own staff only', () => {
    const t = (...x: AccessToken[]) => new Set<AccessToken>(x)
    expect(isMoverStaff({ tokens: t('INSTITUTION_ADMIN'), mode: 'own' })).toBe(true)
    expect(isMoverStaff({ tokens: t('VIEWER:wfhub'), mode: 'own' })).toBe(false)
    expect(isMoverStaff({ tokens: t('WORKFORCE_PARTNER'), mode: 'own' })).toBe(false)
    expect(isMoverStaff({ tokens: t('INSTITUTION_ADMIN'), mode: 'view-as' })).toBe(false)
  })
})

describe('email text', () => {
  it('asks both questions with one-click links and states the consent', () => {
    const { subject, body } = moverEmail(30, 'Greater Louisville')
    expect(subject).toContain('{{firstName}}')
    expect(body).toContain('Did you move to the Greater Louisville area?')
    for (const a of ['moved=yes', 'moved=not_yet', 'moved=not_moving', 'job=region', 'job=elsewhere', 'job=not_yet']) expect(body).toContain(`{{link}}&${a}`)
    expect(body).toContain('counts these answers, in total, in its report to the state. No names are reported.')
  })
  it('asks the employer one question', () => {
    const e = employerEmail({ org: 'One Louisville', firstName: 'Jordan', month: 'November 2026', link: 'https://x.example.com/c?sig=1' })
    expect(e.subject).toBe('Can you confirm Jordan started on about November 2026?')
    expect(e.text).toContain('&a=yes')
    expect(e.text).toContain('&a=not_sure')
  })
})
