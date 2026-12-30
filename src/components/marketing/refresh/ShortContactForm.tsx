'use client'

import { useActionState, useEffect } from 'react'
import { submitContactForm, type ContactFormState } from '@/app/contact/actions'
import { adsEvent } from '@/lib/analytics/ads-events'
import { PILL } from './styles'

const QUIET = 'inline-flex min-h-12 items-center justify-center rounded-full border border-ink bg-white px-8 py-2 text-center text-base font-semibold text-ink hover:bg-muted'

const FIELD = 'mt-1 h-12 w-full rounded-lg border border-input bg-white px-3 text-base font-normal text-ink outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20'

/**
 * An organization's request in three fields. It goes where every contact message goes (admin email, Help inbox, CRM); `request` is the message.
 * `question`: the page's action is somewhere else (sign up, claim), so this form is the quiet way to ask something. It adds an optional
 * question, and its button is outlined so the page keeps one orange action.
 */
export function ShortContactForm({ source, request, button, audience = 'ORGANIZATION', orgLabel = 'Company', question = false }: {
  source: string; request: string; button: string; audience?: 'ORGANIZATION' | 'COACH_RECRUITER'; orgLabel?: string; question?: boolean
}) {
  const [state, action, pending] = useActionState<ContactFormState, FormData>(submitContactForm, undefined)
  const sent = !!state?.sent
  useEffect(() => {
    if (sent) adsEvent('contact_form_sent', { audience, source, form: question ? 'question' : 'short' })
  }, [sent, audience, source, question])

  if (sent) {
    return (
      <div role="status" className="rounded-2xl bg-white p-6 text-ink sm:p-8">
        <p className="text-lg font-semibold">Thanks{state?.name ? `, ${state.name}` : ''}. We have your {question ? 'message' : 'request'}.</p>
        <p className="mt-2 text-base text-muted-foreground">{state?.email ? `We’ll reply to ${state.email}${question ? '' : ' to set up a call'}.` : 'We’ll be in touch.'}</p>
      </div>
    )
  }
  const v = state?.values
  return (
    <form action={action} noValidate className={`space-y-4 rounded-2xl bg-white p-6 text-left text-ink sm:p-8 ${pending ? 'cursor-wait' : ''}`}>
      {question && <h3 className="text-lg font-semibold">Have a question?</h3>}
      <input type="hidden" name="audience" value={audience} />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="message" value={request} />
      {/* Hidden from people; bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block text-sm font-semibold">Your name<input name="fullName" autoComplete="name" required defaultValue={v?.fullName} className={FIELD} /></label>
      <label className="block text-sm font-semibold">Work email<input name="email" type="email" inputMode="email" autoComplete="email" required defaultValue={v?.email} className={FIELD} /></label>
      <label className="block text-sm font-semibold">{orgLabel}<input name="organization" autoComplete="organization" required={audience === 'ORGANIZATION'} defaultValue={v?.organization} className={FIELD} /></label>
      {question && <label className="block text-sm font-semibold">Your question (optional)<textarea name="question" rows={2} maxLength={2000} defaultValue={v?.question} className={`${FIELD} h-auto py-2`} /></label>}
      {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}
      <button type="submit" disabled={pending} className={`w-full ${question ? QUIET : PILL} disabled:cursor-wait disabled:opacity-70`}>{pending ? 'Sending…' : button}</button>
    </form>
  )
}
