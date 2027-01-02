import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import { ADMIN_NOTIFICATION_EMAIL } from '@/lib/admin/auth'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const APPLICATIONS_URL = 'https://admin.launchyournextchapter.com/support/admin/career-applications'

/**
 * Tells the owner, at their own address, about every application to work at NextChapter, with the resume attached when it could be read.
 * (It used to go to careers@, which bounced from October to December 2026, so 13 applications reached nobody.)
 * Never throws: the application is already saved.
 */
export async function sendCareerApplicationEmail(input: {
  fullName: string | null
  email: string
  roleTitle: string
  note: string | null
  fileName: string
  file: Buffer | null
}): Promise<{ sent: boolean }> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set — skipping career application email.')
    return { sent: false }
  }
  try {
    const resend = createResend(process.env.RESEND_API_KEY, 'admin')
    const { error } = await resend.emails.send({
      from: 'NextChapter <support@launchyournextchapter.com>',
      to: ADMIN_NOTIFICATION_EMAIL,
      replyTo: input.email,
      subject: `Application: ${input.roleTitle}, ${input.fullName ?? input.email}`,
      html: `<p><strong>${esc(input.fullName ?? input.email)}</strong>${input.fullName ? ` (${esc(input.email)})` : ''} applied for <strong>${esc(input.roleTitle)}</strong>.</p>${
        input.note ? `<p>What they would do here:<br>${esc(input.note).replace(/\n/g, '<br>')}</p>` : ''
      }<p>${input.file ? 'Resume attached.' : 'The resume could not be attached; open it from the applications page.'} Reply to this email to answer them.</p><p><a href="${APPLICATIONS_URL}">See all applications</a></p>`,
      ...(input.file ? { attachments: [{ filename: input.fileName, content: input.file }] } : {}),
    })
    if (error) {
      console.error('Failed to send career application email:', error)
      return { sent: false }
    }
    return { sent: true }
  } catch (error) {
    console.error('Failed to send career application email:', error)
    return { sent: false }
  }
}
