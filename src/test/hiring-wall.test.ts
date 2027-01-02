import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() }))
const email = vi.hoisted(() => vi.fn())
const download = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: { careerApplication: db } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ storage: { from: () => ({ download }) } }) }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: vi.fn() }))
vi.mock('@/lib/email/send-career-application', () => ({ sendCareerApplicationEmail: email }))

import { isNextChapterApplicant, sendWaitingApplicationsFor } from '@/lib/careers/hiring-wall'

const read = (p: string) => readFileSync(p, 'utf8')
const ADMIN = 'src/app/support/admin/(portal)'

describe('the hiring wall', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    download.mockResolvedValue({ data: new Blob(['x']) })
  })

  it('the hiring page reads applications and no member record', () => {
    const page = read(`${ADMIN}/career-applications/page.tsx`)
    expect(page).not.toMatch(/candidateProfile|candidateId|prisma\.resume\b|admin\/candidates/)
    expect(page).toContain('awaitingAccountSince: null')
  })

  it('every page of an applicant’s member record sits behind the gate', () => {
    expect(read(`${ADMIN}/candidates/[id]/layout.tsx`)).toContain('HiringWallGate')
    expect(read(`${ADMIN}/candidates/[id]/hiring-wall-actions.ts`)).toContain('logAdminAccess')
  })

  it('no admin email reports an applicant’s account activity', () => {
    expect(read('src/lib/email/send-admin-candidate-login.ts')).toContain('isNextChapterApplicant')
    expect(read('src/lib/email/send-admin-new-candidate-account.ts')).toContain('careerApplication.findFirst')
  })

  it('a draft does not make someone an applicant', async () => {
    db.findFirst.mockResolvedValue(null)
    expect(await isNextChapterApplicant('c1')).toBe(false)
    expect(db.findFirst.mock.calls[0][0].where).toEqual({ candidateId: 'c1', awaitingAccountSince: null })
  })

  it('sends a waiting application once when the account is ready', async () => {
    db.findMany.mockResolvedValue([{ id: 'a1' }])
    db.findUniqueOrThrow.mockResolvedValue({ fullName: 'Sample Person', email: 'sample@example.com', roleSlug: null, roleTitle: 'Not listed', note: null, fileName: 'r.pdf', filePath: 'careers/r.pdf' })
    db.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
    await sendWaitingApplicationsFor('c1')
    await sendWaitingApplicationsFor('c1')
    expect(email).toHaveBeenCalledTimes(1)
  })

  it('still tells the owner when the resume file cannot be read', async () => {
    download.mockResolvedValue({ data: null })
    db.findMany.mockResolvedValue([{ id: 'a1' }])
    db.findUniqueOrThrow.mockResolvedValue({ fullName: 'Sample Person', email: 'sample@example.com', roleSlug: null, roleTitle: 'Not listed', note: null, fileName: 'r.pdf', filePath: 'careers/r.pdf' })
    db.updateMany.mockResolvedValue({ count: 1 })
    await sendWaitingApplicationsFor('c1')
    expect(email).toHaveBeenCalledWith(expect.objectContaining({ file: null }))
  })

  it('emails the owner, not a shared address', () => {
    expect(read('src/lib/email/send-career-application.ts')).toContain('to: ADMIN_NOTIFICATION_EMAIL')
  })
})
