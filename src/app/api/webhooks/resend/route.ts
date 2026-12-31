import { NextResponse } from 'next/server'
import { verifyResendSignature } from '@/lib/mailing/webhook-signature'
import { applyResendEvent, type ResendEvent } from '@/lib/mailing/tracking'
import { applyHigherEdEvent } from '@/lib/higher-ed/email-events'
import { applyOutreachEvent } from '@/lib/outreach/events'
import { alertOwnAddressBounce } from '@/lib/email/own-address-bounce'

// Delivery, open, click, bounce and complaint events for list email (the
// Monthly Update and other editions) and for college email to alumni
// (Higher Ed OutreachSend, checked first). Configured in Resend → Webhooks with
// the signing secret in RESEND_WEBHOOK_SECRET. Events for any other email
// the account sends are acknowledged and ignored, except cold outreach tagged
// `outreach`, whose bounces and spam complaints stop further mail, and mail to
// one of our own addresses that was not delivered, which emails the owner.
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!secret) return NextResponse.json({ error: 'not configured' }, { status: 503 })

  const payload = await request.text()
  const ok = verifyResendSignature(
    payload,
    {
      id: request.headers.get('svix-id'),
      timestamp: request.headers.get('svix-timestamp'),
      signature: request.headers.get('svix-signature'),
    },
    secret,
  )
  if (!ok) return NextResponse.json({ error: 'invalid signature' }, { status: 401 })

  let event: ResendEvent
  try {
    event = JSON.parse(payload) as ResendEvent
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }
  await alertOwnAddressBounce(event)
  let result: 'applied' | 'ignored' = (await applyHigherEdEvent(event)) === 'applied' ? 'applied' : await applyResendEvent(event)
  if (result === 'ignored') result = await applyOutreachEvent(event)
  return NextResponse.json({ [result]: event.type })
}
