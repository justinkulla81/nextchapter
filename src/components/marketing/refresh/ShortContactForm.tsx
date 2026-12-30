'use client'

import { useActionState, useEffect } from 'react'
import { submitContactForm, type ContactFormState } from '@/app/contact/actions'
import { adsEvent } from '@/lib/analytics/ads-events'
import { PILL } from './styles'

const FIELD = 'mt-1 h-12 w-full rounded-lg border border-input bg-white px-3 text-base font-normal text-ink outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20'

/** An organization's request in three fields. It goes where every contact message goes (admin email, Help inbox, CRM); `request` is the message, since the form does not ask for one. */
export function ShortContactForm({ source, request, button }: { source: string; request: string; button: string }) {
  const [state, action, pending] = useActionState<ContactFormState, FormData>(submitContactForm, undefined)
  const sent = !!state?.sent
  useEffect(() => {
    if (sent) adsEvent('contact_form_sent', { audience: 'ORGANIZATION', source, form: 'short' })
  }, [sent, source])

  if (sent) {
    return (
      <div role="status" className="rounded-2xl bg-white p-6 text-ink sm:p-8">
        <p className="text-lg font-semibold">Thanks{state?.name ? `, ${state.name}` : ''}. We have your request.</p>
        <p className="mt-2 text-base text-muted-foreground">{state?.email ? `We’ll reply to ${state.email} to set up a call.` : 'We’ll be in touch to set up a call.'}</p>
      </div>
    )
  }
  const v = state?.values
  return (
    <form action={action} noValidate className={`space-y-4 rounded-2xl bg-white p-6 text-left text-ink sm:p-8 ${pending ? 'cursor-wait' : ''}`}>
      <input type="hidden" name="audience" value="ORGANIZATION" />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="message" value={request} />
      {/* Hidden from people; bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block text-sm font-semibold">Your name<input name="fullName" autoComplete="name" required defaultValue={v?.fullName} className={FIELD} /></label>
      <label className="block text-sm font-semibold">Work email<input name="email" type="email" inputMode="email" autoComplete="email" required defaultValue={v?.email} className={FIELD} /></label>
      <label className="block text-sm font-semibold">Company<input name="organization" autoComplete="organization" required defaultValue={v?.organization} className={FIELD} /></label>
      {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}
      <button type="submit" disabled={pending} className={`w-full ${PILL} disabled:cursor-wait disabled:opacity-70`}>{pending ? 'Sending…' : button}</button>
    </form>
  )
}
