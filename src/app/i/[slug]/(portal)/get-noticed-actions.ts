'use server'

// Employer view › Applicants, Get noticed (src/lib/get-noticed/): the member company's "Tell me when someone from the board applies"
// setting, and its own webhooks for flagged applicants (src/lib/warn/webhooks.ts, event applicant_flagged), for its ATS or Zapier.
// The company's hiring contact only.

import { revalidatePath } from 'next/cache'
import { captureServerEvent } from '@/lib/posthog/server'
import { employerRoleError, requireEmployerRole } from '@/lib/higher-ed/access'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { setFlagDigest } from '@/lib/get-noticed/server'
import { createWebhook, deleteWebhook, sendTestWebhook, setWebhookActive } from '@/lib/warn/webhooks'
import { displayUrl } from '@/lib/warn/webhook-rules'
import type { WebhookActionResult, WebhookFormState } from './warn-webhook-actions'

const DEMO = 'On a demo nothing is saved.'

async function company(slug: string) {
  const ctx = await requireEmployerRole(slug, 'hiring')
  if (!ctx) return { error: employerRoleError('hiring') } as const
  const c = await memberCompanyFor(ctx)
  if (!c) return { error: 'Your login isn’t connected to a member company. Ask the organization for an invite.' } as const
  return { ctx, c }
}

export async function setFlagDigestAction(slug: string, on: boolean): Promise<WebhookActionResult> {
  const r = await company(slug)
  if ('error' in r) return { ok: false, message: r.error! }
  if (r.ctx.institution.isDemo) return { ok: true, message: DEMO }
  const out = await setFlagDigest(r.ctx.institution.id, r.c.id, on, r.ctx.email ?? r.ctx.userId)
  if ('error' in out) return { ok: false, message: out.error }
  captureServerEvent(r.ctx.userId, 'employer_flag_digest_set', { institutionId: r.ctx.institution.id, companyId: r.c.id, on })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'On. People from the board who applied in your system can let you know; you’ll see them here and in your Tuesday email.' : 'Off. Nobody from the board is offered the option to let you know.' }
}

export async function createEmployerWebhookAction(slug: string, _prev: WebhookFormState, f: FormData): Promise<WebhookFormState> {
  const r = await company(slug)
  const values = { url: String(f.get('url') ?? ''), states: '', counties: '' }
  if ('error' in r) return { error: r.error, values }
  if (r.ctx.institution.isDemo) return { error: DEMO, values }
  const out = await createWebhook({ institutionId: r.ctx.institution.id, memberCompanyId: r.c.id, url: values.url, areas: [], events: ['applicant_flagged'], createdBy: r.ctx.email ?? r.ctx.userId })
  if ('error' in out) return { error: out.error, values }
  captureServerEvent(r.ctx.userId, 'employer_webhook_created', { institutionId: r.ctx.institution.id, companyId: r.c.id, subscriptionId: out.id, host: displayUrl(values.url).split('/')[0], events: ['applicant_flagged'] })
  await recordInstitutionAudit(r.ctx, 'warn_webhook.created', { type: 'warn_webhook', id: out.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { created: { id: out.id, secret: out.secret, url: displayUrl(values.url) } }
}

export async function testEmployerWebhookAction(slug: string, id: string): Promise<WebhookActionResult> {
  const r = await company(slug)
  if ('error' in r) return { ok: false, message: r.error! }
  const out = await sendTestWebhook(r.ctx.institution.id, id, r.c.id)
  if (!out) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(r.ctx.userId, 'employer_webhook_test_sent', { institutionId: r.ctx.institution.id, companyId: r.c.id, subscriptionId: id, ok: out.ok, statusCode: out.status })
  revalidatePath(`/i/${slug}`, 'layout')
  return out.ok
    ? { ok: true, message: `Test delivered (your server answered ${out.status}).` }
    : { ok: false, message: `The test did not go through: ${out.error ?? 'no answer'}. Check the address and that your server answers 2xx to a POST.` }
}

export async function setEmployerWebhookActiveAction(slug: string, id: string, active: boolean): Promise<WebhookActionResult> {
  const r = await company(slug)
  if ('error' in r) return { ok: false, message: r.error! }
  if (!(await setWebhookActive(r.ctx.institution.id, id, active, r.c.id))) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(r.ctx.userId, active ? 'employer_webhook_enabled' : 'employer_webhook_disabled', { institutionId: r.ctx.institution.id, companyId: r.c.id, subscriptionId: id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: active ? 'Turned on. Applicants who share their profile with you from now on will be sent.' : 'Turned off. Nothing is sent until you turn it back on.' }
}

export async function deleteEmployerWebhookAction(slug: string, id: string): Promise<WebhookActionResult> {
  const r = await company(slug)
  if ('error' in r) return { ok: false, message: r.error! }
  if (!(await deleteWebhook(r.ctx.institution.id, id, r.c.id))) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(r.ctx.userId, 'employer_webhook_deleted', { institutionId: r.ctx.institution.id, companyId: r.c.id, subscriptionId: id })
  await recordInstitutionAudit(r.ctx, 'warn_webhook.deleted', { type: 'warn_webhook', id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Deleted, with its delivery log.' }
}
