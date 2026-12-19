import { describe, expect, it } from 'vitest'
import { isHumanOutreachClick, isHumanOutreachOpen, linkKind, outreachKind, requestIp } from '@/lib/crm/outreach-human'
import { adminCopySubject, adminPreviewContent } from '@/lib/leads/lifecycle/admin-copy'

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const sent = new Date('2026-12-19T10:00:00Z')

describe('CRM outreach click and open filter', () => {
  it('counts a person clicking a while after the send', () => {
    expect(isHumanOutreachClick({ ip: '73.15.20.4', userAgent: CHROME, at: new Date('2026-12-19T12:00:00Z'), deliveredAt: sent })).toBe(true)
  })
  it('drops a click within two minutes of the send (mail scanners)', () => {
    expect(isHumanOutreachClick({ ip: '73.15.20.4', userAgent: CHROME, at: new Date('2026-12-19T10:00:30Z'), deliveredAt: sent })).toBe(false)
  })
  it('drops a bot browser and a private address', () => {
    expect(isHumanOutreachClick({ ip: '73.15.20.4', userAgent: 'Googlebot/2.1', at: new Date('2026-12-19T12:00:00Z'), deliveredAt: sent })).toBe(false)
    expect(isHumanOutreachClick({ ip: '10.0.0.5', userAgent: CHROME, at: new Date('2026-12-19T12:00:00Z'), deliveredAt: sent })).toBe(false)
  })
  it('drops the bare Apple privacy relay open', () => {
    expect(isHumanOutreachOpen({ ip: '73.15.20.4', userAgent: 'Mozilla/5.0', at: new Date('2026-12-19T12:00:00Z'), deliveredAt: sent })).toBe(false)
  })
  it('reads the first forwarded address', () => {
    expect(requestIp(new Headers({ 'x-forwarded-for': '73.15.20.4, 10.0.0.1' }))).toBe('73.15.20.4')
    expect(requestIp(new Headers())).toBeNull()
  })
  it('names the email and link kinds', () => {
    expect(outreachKind('lifecycle:nudge1:a@example.com')).toEqual({ family: 'lead_lifecycle', step: 'nudge1' })
    expect(outreachKind(null)).toEqual({ family: 'crm_outreach', step: null })
    expect(linkKind('https://launchyournextchapter.com/api/lead-job/tok?job=abc123def456')).toBe('job')
    expect(linkKind('https://launchyournextchapter.com/onboarding/account-ready?t=x')).toBe('account')
  })
})

describe("owner's copy of a lead email", () => {
  it('has plain links: jobs open the job page, nothing signed for the lead', () => {
    const preview = adminPreviewContent({
      subject: 's',
      headline: 'h',
      paragraphs: [],
      benefits: [],
      ctaLabel: 'Open my free account',
      footerNote: '',
      jobs: [{ title: 'Quality Manager', company: 'Acme', place: null, url: 'https://launchyournextchapter.com/api/lead-job/SECRET?job=cmabc123def456&step=nudge1' }],
      choices: [{ label: 'Laid off', url: 'https://launchyournextchapter.com/api/lead-journey/SECRET?p=laid-off' }],
    })
    expect(JSON.stringify(preview)).not.toContain('SECRET')
    expect(preview.jobs?.[0].url).toMatch(/\/jobs\/cmabc123def456$/)
    expect(adminCopySubject('Three more like it', 'nctest1@example.com')).toBe('[Copy, sent to nctest1@example.com] Three more like it')
  })
})
