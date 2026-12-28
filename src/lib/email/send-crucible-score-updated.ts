import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import CrucibleScoreUpdatedEmail from '@/emails/crucible-score-updated'

// Same shape as send-crucible-contest-invite.ts: skips without RESEND_API_KEY and never throws.
export async function sendCrucibleScoreUpdatedEmail(
  email: string,
  props: { score: number; previousScore: number; partsGraded: string[]; resultsUrl: string }
): Promise<{ sent: boolean }> {
  if (!process.env.RESEND_API_KEY) return { sent: false }
  try {
    const resend = createResend(process.env.RESEND_API_KEY)
    const { error } = await resend.emails.send({
      from: 'noexperienceneeded.ai <support@launchyournextchapter.com>',
      replyTo: 'support@launchyournextchapter.com',
      to: email,
      subject: `Your full score is in: ${props.score}/100`,
      react: CrucibleScoreUpdatedEmail(props),
    })
    if (error) {
      console.error('Failed to send score update email:', error)
      return { sent: false }
    }
    return { sent: true }
  } catch (error) {
    console.error('Failed to send score update email:', error)
    return { sent: false }
  }
}
