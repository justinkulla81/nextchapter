import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/org-claims/approval', () => ({ pendingClaims: async () => [] }))

const { needsAnswer } = await import('@/lib/crm/today-load')
const { whenLabel, lastTouchLabel } = await import('@/lib/crm/today')

const r = (subject: string, body = 'Sounds good, can we talk Tuesday?', email = 'dana@example.org', outcome: string | null = null) => ({ subject, body, email, outcome })

describe('CRM Today: which replies need an answer', () => {
  it('keeps a person writing back', () => {
    expect(needsAnswer(r('Re: NextChapter'))).toBe(true)
    expect(needsAnswer(r('Next week', 'Can you do Thursday?'))).toBe(true)
  })
  it('drops our own product emails, reports and booking notices', () => {
    for (const s of ['Your application: Senior Tax Manager at Verint', 'Saved: CFO at Page', 'Three more like Compliance Analyst', '2 new jobs: marketing manager in chicago',
      '1 new job: x', 'What the market sees when it reads you', '[Preview] Report Domain: launchyournextchapter.com', 'Appointment booked: 45 Min Google Meet', 'Accepted: NextChapter (Taylor/Justin)']) {
      expect(needsAnswer(r(s)), s).toBe(false)
    }
  })
  it('drops automatic replies, a no, and mail from our own domain', () => {
    expect(needsAnswer(r('On Maternity Leave Re: Commercial API', 'I am on maternity leave'))).toBe(false)
    expect(needsAnswer(r('Re: hello', 'Please remove me from your list'))).toBe(false)
    expect(needsAnswer(r('Re: hi', 'thanks', 'justin+jobalert@launchyournextchapter.com'))).toBe(false)
    expect(needsAnswer(r('Re: hi', 'thanks', 'x@example.org', 'Reply: auto'))).toBe(false)
  })
})

describe('CRM Today labels', () => {
  const now = new Date('2026-12-03T15:00:00Z')
  it('says how overdue or how recent', () => {
    expect(whenLabel({ kind: 'task', at: new Date('2026-11-30T15:00:00Z') }, now)).toBe('3 days overdue')
    expect(whenLabel({ kind: 'task', at: new Date('2026-12-03T20:00:00Z') }, now)).toBe('due today')
    expect(whenLabel({ kind: 'reply', at: new Date('2026-12-02T14:00:00Z') }, now)).toBe('yesterday')
    expect(lastTouchLabel(null, now)).toBe('never contacted')
  })
})
