import { beforeEach, describe, expect, it, vi } from 'vitest'

process.env.CRON_SECRET = process.env.CRON_SECRET || 'test-secret'

const create = vi.fn()
const update = vi.fn()
const findUnique = vi.fn()
const instFind = vi.fn()
const capture = vi.fn()
const member = vi.fn()
const saveJob = vi.fn()
const confirm = vi.fn()
let cookieValue: string | undefined

vi.mock('@/lib/prisma', () => ({
  prisma: {
    homepageLead: { findUnique: (...a: unknown[]) => findUnique(...a), create: (...a: unknown[]) => create(...a), update: (...a: unknown[]) => update(...a) },
    institution: { findUnique: (...a: unknown[]) => instFind(...a) },
  },
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }) }))
vi.mock('@/lib/http/client-ip', () => ({ getClientIp: async () => '203.0.113.9' }))
vi.mock('@/lib/security/rate-limit', () => ({ allowByIp: async () => true, allowByTarget: async () => true, HOUR_MS: 3_600_000, DAY_MS: 86_400_000 }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: (...a: unknown[]) => capture(...a) }))
vi.mock('@/lib/leads/job-alerts', () => ({ sendAlertConfirmation: (...a: unknown[]) => confirm(...a) }))
vi.mock('@/lib/leads/job-alert-config', () => ({ jobAlertEmailsOn: () => true }))
vi.mock('@/lib/leads/notify-new-lead', () => ({ notifyNewLead: () => {} }))
vi.mock('@/lib/leads/member-job-link', () => ({ isMemberEmail: (...a: unknown[]) => member(...a) }))
vi.mock('@/lib/leads/apply-save', () => ({ saveAppliedJob: (...a: unknown[]) => saveJob(...a) }))

import { saveRegionSignup } from '@/lib/regions/region-signup-actions'
import { referralTag } from '@/lib/regions/referral'
import { REF_COOKIE, refCookieValue, refFromCookie, shareLinks, shareTarget, shareUrl } from '@/lib/regions/referral-share'
import { regionAlertCandidate, type RegionAlertRow } from '@/lib/workforce/grant-alert-lead'
import { LEAD_SOURCES, checkLead, qualifiedLeads } from '@/lib/workforce/grant-leads'
import { KY_TALENT_GRANT } from '@/lib/workforce/grant-config'
import { regionBySlug } from '@/lib/regions/regions'

const region = regionBySlug('louisville-ky')!
const ORG = 'inst_one_lou'

function form(fields: Record<string, string>): FormData {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

/** The row the action wrote, as the grant report reads it back (confirmed). */
function rowFrom(data: Record<string, unknown>): RegionAlertRow {
  return {
    email: data.email as string, createdAt: new Date('2027-03-01'), homeState: (data.homeState as string) ?? '', followUpOrg: (data.followUpOrg as string) ?? null,
    followUpAt: (data.followUpAt as Date) ?? null, searchQ: data.searchQ as string, situation: data.situation as string, confirmedAt: new Date('2027-03-02'), referredBy: (data.referredBy as string) ?? null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  cookieValue = undefined
  findUnique.mockResolvedValue(null)
  instFind.mockResolvedValue({ id: ORG })
  member.mockResolvedValue(false)
  confirm.mockResolvedValue(true)
  saveJob.mockResolvedValue({ saved: true })
  const row = { id: 'lead1', unsubscribeToken: 'tok', confirmedAt: null, confirmSentAt: null, homeState: '', followUpOrg: null }
  create.mockResolvedValue(row)
  update.mockResolvedValue(row)
})

describe('the region board one sign-up', () => {
  it('creates the job alert with the board filters and the role, and the answers qualify as a grant lead', async () => {
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'Pat@Example.com', homeState: 'OH', role: 'engineering', followUp: 'yes', search: 'county=21111' }))
    expect(r?.saved).toBe(true)
    expect(r?.institutionId).toBe(ORG)
    const data = create.mock.calls[0][0].data
    expect(data).toMatchObject({ email: 'pat@example.com', kind: 'region_job_alert', searchLoc: 'louisville-ky', homeState: 'OH', followUpOrg: ORG })
    expect(new URLSearchParams(data.searchQ).get('role')).toBe('engineering')
    expect(new URLSearchParams(data.searchQ).get('county')).toBe('21111')
    expect(data.referredBy).toBeUndefined()
    expect(confirm).toHaveBeenCalledTimes(1)
    const cand = regionAlertCandidate(rowFrom(data), region, ORG, KY_TALENT_GRANT)
    expect(checkLead(cand, KY_TALENT_GRANT)).toEqual({ lead: true })
    expect(cand.source).toBe('board')
  })

  it('is not a lead without the follow-up tick or when they live in Kentucky', async () => {
    await saveRegionSignup('louisville-ky', undefined, form({ email: 'sam@example.com', homeState: 'OH', role: 'lab-science' }))
    const noTick = regionAlertCandidate(rowFrom(create.mock.calls[0][0].data), region, ORG, KY_TALENT_GRANT)
    expect(checkLead(noTick, KY_TALENT_GRANT)).toEqual({ lead: false, miss: 'no_consent' })
    await saveRegionSignup('louisville-ky', undefined, form({ email: 'kim@example.com', homeState: 'KY', role: 'engineering', followUp: 'yes' }))
    const inState = regionAlertCandidate(rowFrom(create.mock.calls[1][0].data), region, ORG, KY_TALENT_GRANT)
    expect(checkLead(inState, KY_TALENT_GRANT)).toEqual({ lead: false, miss: 'in_state' })
  })

  it('"Other" keeps the title as the keyword, and a target title still counts', async () => {
    await saveRegionSignup('louisville-ky', undefined, form({ email: 'lee@example.com', homeState: 'TX', role: 'other', title: 'Quality chemist', followUp: 'yes' }))
    const data = create.mock.calls[0][0].data
    expect(new URLSearchParams(data.searchQ).get('q')).toBe('Quality chemist')
    expect(checkLead(regionAlertCandidate(rowFrom(data), region, ORG, KY_TALENT_GRANT), KY_TALENT_GRANT)).toEqual({ lead: true })
  })

  it('merges into an existing sign-up: no new row, blanks filled, nothing overwritten, and a member account is told', async () => {
    const old = { id: 'old', unsubscribeToken: 'tok', confirmedAt: new Date(), confirmSentAt: new Date(), homeState: 'IN', followUpOrg: null }
    findUnique.mockResolvedValue(old)
    update.mockResolvedValue({ ...old, followUpOrg: ORG })
    member.mockResolvedValue(true)
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'pat@example.com', homeState: 'OH', followUp: 'yes' }))
    expect(create).not.toHaveBeenCalled()
    const data = update.mock.calls[0][0].data
    expect(data.homeState).toBeUndefined()
    expect(data.followUpOrg).toBe(ORG)
    expect(data.referredBy).toBeUndefined()
    expect(r).toMatchObject({ saved: true, returning: true, existingAccount: true })
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps the answers on an invalid email and saves nothing', async () => {
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'not-an-email', homeState: 'OH', role: 'engineering', followUp: 'yes' }))
    expect(r?.error).toMatch(/valid email/)
    expect(r).toMatchObject({ email: 'not-an-email', homeState: 'OH', role: 'engineering', followUp: true })
    expect(create).not.toHaveBeenCalled()
  })

  it('accepts a shared mailbox for the job email', async () => {
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'info@smallshop.example' }))
    expect(r?.saved).toBe(true)
  })

  it('on a job page saves the job too, and a failed save never fails the sign-up', async () => {
    saveJob.mockRejectedValueOnce(new Error('down'))
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'pat@example.com', jobId: 'cjob123456' }))
    expect(r).toMatchObject({ saved: true, jobSaved: false })
    expect((saveJob.mock.calls[0][1] as FormData).get('jobId')).toBe('cjob123456')
  })
})

describe('referrals', () => {
  it('a friend who came through a share link is credited to the sharer and counts under "Referrals"', async () => {
    const sharer = referralTag('sharer@example.com')!
    cookieValue = refCookieValue('louisville-ky', sharer)
    const r = await saveRegionSignup('louisville-ky', undefined, form({ email: 'friend@example.com', homeState: 'GA', role: 'logistics-management', followUp: 'yes' }))
    const data = create.mock.calls[0][0].data
    expect(data.referredBy).toBe(sharer)
    expect(r?.refTag).toBe(referralTag('friend@example.com'))
    expect(capture).toHaveBeenCalledWith('friend@example.com', 'referral_signup', expect.objectContaining({ referrerKnown: true }))
    const leads = qualifiedLeads([regionAlertCandidate(rowFrom(data), region, ORG, KY_TALENT_GRANT)], KY_TALENT_GRANT)
    expect(leads.map((l) => l.source)).toEqual(['referral'])
    expect(LEAD_SOURCES.map((s) => s.label)).toContain('Referrals')
  })

  it('never credits a person to their own link', async () => {
    cookieValue = refCookieValue('louisville-ky', referralTag('pat@example.com')!)
    await saveRegionSignup('louisville-ky', undefined, form({ email: 'pat@example.com' }))
    expect(create.mock.calls[0][0].data.referredBy).toBeUndefined()
  })

  it('tags are stable, name nobody, and are read only for their region', () => {
    const t = referralTag('Pat@Example.com')!
    expect(t).toBe(referralTag('pat@example.com'))
    expect(t).toMatch(/^[A-Za-z0-9_-]{12}$/)
    expect(t).not.toContain('pat')
    expect(refFromCookie(refCookieValue('louisville-ky', t), 'louisville-ky')).toBe(t)
    expect(refFromCookie(refCookieValue('louisville-ky', t), 'other-region')).toBeNull()
    expect(REF_COOKIE).not.toBe('nc_ref')
  })

  it('builds send-it-yourself links and sends the friend to the job or the board', () => {
    const url = shareUrl('louisville-ky', 'abcdefghijkl', 'cjob123456')
    expect(url).toBe('https://launchyournextchapter.com/jobs/region/louisville-ky/share?ref=abcdefghijkl&job=cjob123456')
    const l = shareLinks(url, 'Greater Louisville', { title: 'Engineer', company: 'Acme' })
    expect(l.email.startsWith('mailto:?subject=')).toBe(true)
    expect(decodeURIComponent(l.email)).toContain('Louisville')
    expect(l.linkedin).toContain(encodeURIComponent(url))
    expect(shareTarget('louisville-ky', 'cjob123456')).toBe('/jobs/cjob123456?board=louisville-ky')
    expect(shareTarget('louisville-ky', '../evil')).toBe('/jobs/region/louisville-ky')
  })
})
