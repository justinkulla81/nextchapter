import 'server-only'
import type { ResendEvent } from '@/lib/mailing/tracking'
import { createResend } from '@/lib/email/resend-client'
import { captureServerEvent } from '@/lib/posthog/server'
import { allowByTarget } from '@/lib/security/rate-limit'
import { undeliveredOwnAddresses } from '@/lib/email/own-address-rules'

const ALERT_TO = 'justin@launchyournextchapter.com'
/** Used when the address that failed is the alert address itself. */
const BACKUP_TO = 'support@launchyournextchapter.com'

/**
 * Tells the owner when an email to one of our own addresses could not be delivered. careers@ did not exist from October to December
 * 2026: every application notice to it bounced, the webhook ignored the event (it was not list mail), and nobody knew. At most one
 * email a day per address. Never throws.
 */
export async function alertOwnAddressBounce(event: ResendEvent): Promise<void> {
  try {
    for (const address of undeliveredOwnAddresses(event)) {
      if (!(await allowByTarget('own-address-bounce', address, 1, 86_400_000))) continue
      captureServerEvent('system', 'own_address_undelivered', { address, type: event.type })
      if (!process.env.RESEND_API_KEY) continue
      const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({
        from: 'NextChapter <support@launchyournextchapter.com>',
        to: address === ALERT_TO ? BACKUP_TO : ALERT_TO,
        subject: `Email to ${address} is not being delivered`,
        text: `An email we sent to ${address} was not delivered, so anything the site sends there is being lost.\n\nWhat to do: check that the address exists in Google Admin (https://admin.google.com, Users, then the account's email aliases). If it was missing, the address may also need to be taken off Resend's suppression list at https://resend.com/emails/suppressions.${event.data.bounce?.message ? `\n\nThe mail server said: ${event.data.bounce.message.slice(0, 400)}` : ''}`,
      })
      if (error) console.error('Own-address bounce alert not sent', error)
    }
  } catch (e) {
    console.error('Own-address bounce alert failed', e)
  }
}
