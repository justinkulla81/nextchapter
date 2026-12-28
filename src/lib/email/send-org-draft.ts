import 'server-only'
import { createResend } from '@/lib/email/resend-client'

// A note an organization's staff drafted and reviewed in the portal (a pledge invitation, a monthly mover-interest report), sent as
// plain text from NextChapter on the organization's behalf. Replies go to the staff member who sent it.
export async function sendOrgDraftEmail(args: { to: string; replyTo: string | null; orgName: string; subject: string; body: string }) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set — skipping organization email.')
    return { sent: false as const }
  }
  try {
    const resend = createResend(process.env.RESEND_API_KEY, 'employer')
    const { error } = await resend.emails.send({
      from: `${args.orgName.replace(/[<>"]/g, '').slice(0, 60)} via NextChapter <support@launchyournextchapter.com>`,
      to: args.to,
      ...(args.replyTo ? { replyTo: args.replyTo } : {}),
      subject: args.subject,
      text: args.body,
    })
    if (error) {
      console.error('Failed to send organization email:', error)
      return { sent: false as const }
    }
    return { sent: true as const }
  } catch (error) {
    console.error('Failed to send organization email:', error)
    return { sent: false as const }
  }
}
