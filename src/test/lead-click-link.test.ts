import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const capture = vi.fn()
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: (...a: unknown[]) => capture(...a) }))
const findUnique = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: { homepageLead: { findUnique: (...a: unknown[]) => findUnique(...a) }, candidateProfile: { findFirst: async () => null } } }))

import { NextRequest } from 'next/server'
import { buildLeadClickUrl, digestKindForLead, leadLinker, readLeadClickUrl } from '@/lib/email/lead-click-link'
import { GET } from '@/app/api/e/lead/route'
import { GET as alertClick } from '@/app/api/job-alerts/click/[token]/route'

const APP = 'https://launchyournextchapter.com'
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_7) AppleWebKit/537.36 Chrome/152.0.0.0 Safari/537.36'
const click = { email: 'a@example.org', emailKind: 'newsletter_weekly', linkKind: 'page', leadKind: 'newsletter' } as const

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'secret')
  vi.stubEnv('MAILING_UNSUBSCRIBE_SECRET', 'unsub-secret')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', APP)
  capture.mockReset()
  findUnique.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

describe('lead email click links', () => {
  it('round-trips, with the UTM tags put on the destination before signing and no bare address in the URL', () => {
    const built = buildLeadClickUrl(APP, click, `${APP}/news`)
    expect(built.startsWith(`${APP}/api/e/lead?`)).toBe(true)
    expect(built).not.toContain('a@example.org')
    const read = readLeadClickUrl(new URL(built).searchParams)!
    expect(read.email).toBe('a@example.org')
    expect(read.emailKind).toBe('newsletter_weekly')
    expect(read.linkKind).toBe('page')
    expect(read.leadKind).toBe('newsletter')
    const dest = new URL(read.url)
    expect(dest.pathname).toBe('/news')
    expect(dest.searchParams.get('utm_source')).toBe('email')
    expect(dest.searchParams.get('utm_campaign')).toBe('newsletter_weekly')
  })

  it('keeps the CTA label arm as utm_content, and leaves an outside article untagged', () => {
    const link = leadLinker(APP, 'a@example.org', 'journey_plan', 'journey')
    const cta = readLeadClickUrl(new URL(link(`${APP}/start/laid-off`, 'cta', { utmContent: 'cta_b' })).searchParams)!
    expect(new URL(cta.url).searchParams.get('utm_content')).toBe('cta_b')
    const outside = readLeadClickUrl(new URL(link('https://news.example.com/story', 'article')).searchParams)!
    expect(outside.url).toBe('https://news.example.com/story')
  })

  it('rejects a tampered destination, recipient, email kind, link kind or job', () => {
    const u = new URL(buildLeadClickUrl(APP, { ...click, linkKind: 'job', jobId: 'job1' }, `${APP}/jobs/job1`))
    const evil = Buffer.from('https://evil.example/', 'utf8').toString('base64url')
    for (const [k, v] of [['u', evil], ['e', 'journey_plan'], ['l', 'cta'], ['j', 'job2'], ['lk', 'job_alert'], ['r', 'x.y.z']] as const) {
      const p = new URLSearchParams(u.searchParams)
      p.set(k, v)
      expect(readLeadClickUrl(p)).toBeNull()
    }
  })

  it('rejects a link signed with another secret', () => {
    const built = new URL(buildLeadClickUrl(APP, click, `${APP}/news`))
    vi.stubEnv('CRON_SECRET', 'other')
    expect(readLeadClickUrl(built.searchParams)).toBeNull()
  })

  it('falls back to the tagged URL when no secret is set, so a send is never blocked', () => {
    vi.stubEnv('CRON_SECRET', '')
    expect(buildLeadClickUrl(APP, click, `${APP}/news`)).toBe(`${APP}/news?utm_source=email&utm_medium=email&utm_campaign=newsletter_weekly`)
  })

  it('maps alert lead kinds to their digest', () => {
    expect(digestKindForLead('job_alert')).toBe('job_alert_digest')
    expect(digestKindForLead('layoff_alert')).toBe('layoff_alert_digest')
    expect(digestKindForLead('deadline_reminders')).toBe('deadline_reminder')
    expect(digestKindForLead('journey')).toBeNull()
  })
})

describe('GET /api/e/lead', () => {
  const req = (url: string, ua: string | null) => new NextRequest(url, { headers: ua ? { 'user-agent': ua } : {} })

  it('counts a person, keyed on the address, and redirects to the signed destination', async () => {
    const built = buildLeadClickUrl(APP, { ...click, emailKind: 'journey_plan', linkKind: 'cta', leadKind: 'journey' }, `${APP}/start/laid-off`)
    const res = await GET(req(built, CHROME))
    expect(res.headers.get('location')).toBe(`${APP}/start/laid-off?utm_source=email&utm_medium=email&utm_campaign=journey_plan`)
    expect(capture).toHaveBeenCalledWith('a@example.org', 'email_link_clicked', expect.objectContaining({ email_kind: 'journey_plan', link_kind: 'cta', leadKind: 'journey', jobId: null }))
  })

  it('redirects a mail scanner (or no user agent) without counting it', async () => {
    const built = buildLeadClickUrl(APP, click, `${APP}/news`)
    for (const ua of ['Mozilla/5.0 (compatible; Proofpoint)', 'Mozilla/5.0 GoogleImageProxy', null]) {
      const res = await GET(req(built, ua))
      expect(res.headers.get('location')).toContain(`${APP}/news`)
    }
    expect(capture).not.toHaveBeenCalled()
  })

  it('sends a forged link to the homepage, never to its target', async () => {
    const forged = `${APP}/api/e/lead?r=x.y.z&e=newsletter_weekly&l=page&u=${Buffer.from('https://evil.example/').toString('base64url')}&t=nope`
    const res = await GET(req(forged, CHROME))
    expect(res.headers.get('location')).toBe(`${APP}/`)
    expect(capture).not.toHaveBeenCalled()
  })
})

describe('GET /api/job-alerts/click/<token>', () => {
  const go = (q: string, ua: string) => alertClick(new NextRequest(`${APP}/api/job-alerts/click/tok${q}`, { headers: { 'user-agent': ua } }), { params: Promise.resolve({ token: 'tok' }) })

  it('counts a person on a job link and tags the job page with the digest campaign', async () => {
    findUnique.mockResolvedValue({ email: 'a@example.org', kind: 'job_alert' })
    const to = new URL((await go('?j=job1', CHROME)).headers.get('location')!)
    expect(to.pathname).toBe('/jobs/job1')
    expect(to.searchParams.get('utm_campaign')).toBe('job_alert_digest')
    expect(capture).toHaveBeenCalledWith('a@example.org', 'email_link_clicked', expect.objectContaining({ email_kind: 'job_alert_digest', link_kind: 'job', jobId: 'job1', leadKind: 'job_alert' }))
  })

  it('does not count a scanner as a person (alert_clicked stays as it was)', async () => {
    findUnique.mockResolvedValue({ email: 'a@example.org', kind: 'layoff_alert' })
    const to = new URL((await go('?to=/layoffs/company/acme', 'Mozilla/5.0 (compatible; Barracuda)')).headers.get('location')!)
    expect(to.pathname).toBe('/layoffs/company/acme')
    expect(to.searchParams.get('utm_campaign')).toBe('layoff_alert_digest')
    expect(capture.mock.calls.map((c) => c[1])).toEqual(['alert_clicked'])
  })
})
