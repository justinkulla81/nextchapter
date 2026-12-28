import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import PartnerNetworkInviteEmail from '@/emails/partner-network-invite'

// One partner organization's invitation, to the contact the organization's administrator listed. Reply goes to that administrator.
export async function sendPartnerNetworkInviteEmail(args: { to: string; replyTo: string | null; orgName: string; partnerName: string; contactName: string | null; inviteUrl: string; sees: string }) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set — skipping partner invite email.')
    return { sent: false as const }
  }
  try {
    const resend = createResend(process.env.RESEND_API_KEY, 'organization')
    const { error } = await resend.emails.send({
      from: 'NextChapter <support@launchyournextchapter.com>',
      to: args.to,
      ...(args.replyTo ? { replyTo: args.replyTo } : {}),
      subject: `${args.orgName} invited ${args.partnerName} to its talent network`,
      react: PartnerNetworkInviteEmail({ orgName: args.orgName, partnerName: args.partnerName, contactName: args.contactName, inviteUrl: args.inviteUrl, sees: args.sees }),
    })
    if (error) {
      console.error('Failed to send partner invite email:', error)
      return { sent: false as const }
    }
    return { sent: true as const }
  } catch (error) {
    console.error('Failed to send partner invite email:', error)
    return { sent: false as const }
  }
}
