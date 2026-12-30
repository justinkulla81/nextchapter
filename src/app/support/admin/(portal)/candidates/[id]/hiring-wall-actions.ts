'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { logAdminAccess, validateAdminAccessReason } from '@/lib/admin/access-log'
import { SUPPORT_VIEW_SECONDS, supportViewCookie } from '@/lib/careers/support-view'
import { captureServerEvent } from '@/lib/posthog/server'

export async function openForSupport(_prev: { error?: string } | undefined, formData: FormData): Promise<{ error?: string } | undefined> {
  const admin = await requireAdmin()
  const candidateId = String(formData.get('candidateId') ?? '')
  const reason = validateAdminAccessReason(String(formData.get('reason') ?? ''))
  if (!/^[a-z0-9]{10,40}$/i.test(candidateId)) return { error: 'We could not tell whose record this is. Reload the page.' }
  if (!reason) return { error: 'Say what this person needs help with.' }
  await logAdminAccess({ adminEmail: admin.email!, viewedCandidateId: candidateId, surface: 'admin/candidates (applicant to NextChapter)', reason: reason.slice(0, 500) })
  captureServerEvent(candidateId, 'applicant_record_opened_for_support', { candidateId })
  ;(await cookies()).set(supportViewCookie(candidateId), '1', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SUPPORT_VIEW_SECONDS })
  redirect(`/support/admin/candidates/${candidateId}`)
}
