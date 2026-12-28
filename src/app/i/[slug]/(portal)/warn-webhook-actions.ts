'use server'

// Admin › Layoff data feed: add, test, turn off and delete the organization's webhooks (src/lib/warn/webhooks.ts): layoff notices,
// and, if picked, sign-ups, introduction requests and confirmed moves (src/lib/warn/webhook-events.ts).
// Admins only, whole organization only.

import { revalidatePath } from 'next/cache'
import { requireWorkspace, WorkspaceAccessError } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { orgRegion } from '@/lib/warn/region-export'
import { parseRegionInput, type RegionArea } from '@/lib/warn/region-export-rules'
import { cleanEvents } from '@/lib/warn/webhook-events'
import { createWebhook, deleteWebhook, sendTestWebhook, setWebhookActive } from '@/lib/warn/webhooks'
import { displayUrl } from '@/lib/warn/webhook-rules'

export type WebhookFormState = { error?: string; values?: { url: string; states: string; counties: string; events?: string[] }; created?: { id: string; secret: string; url: string } }
export type WebhookActionResult = { ok: boolean; message: string }

async function admin(slug: string) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) throw new WorkspaceAccessError(`Whole-organization setting at ${slug}`)
  return ctx
}

export async function createWarnWebhookAction(slug: string, _prev: WebhookFormState, f: FormData): Promise<WebhookFormState> {
  const ctx = await admin(slug)
  const events = cleanEvents(f.getAll('events'), 'org')
  const values = { url: String(f.get('url') ?? ''), states: String(f.get('states') ?? ''), counties: String(f.get('counties') ?? ''), events }
  if (!events.length) return { error: 'Pick at least one thing to send.', values }
  // The region narrows layoff notices only; the other events are the organization's own.
  let areas: RegionArea[] = []
  if (events.includes('layoff')) {
    const allowed = await orgRegion(ctx.institution.id)
    const region = parseRegionInput(values.states, values.counties, allowed.length ? allowed : null)
    if (!region.ok) return { error: region.error, values }
    areas = region.areas
  }
  const url = values.url
  const r = await createWebhook({ institutionId: ctx.institution.id, url, areas, events, createdBy: ctx.email ?? ctx.userId })
  if ('error' in r) return { error: r.error, values }
  captureServerEvent(ctx.userId, 'warn_webhook_created', {
    orgId: ctx.institution.id, subscriptionId: r.id, host: displayUrl(url).split('/')[0], events,
    states: areas.map((a) => a.state), counties: areas.flatMap((a) => a.counties.map((c) => `${a.state}:${c}`)),
  })
  await recordInstitutionAudit(ctx, 'warn_webhook.created', { type: 'warn_webhook', id: r.id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { created: { id: r.id, secret: r.secret, url: displayUrl(url) } }
}

export async function testWarnWebhookAction(slug: string, id: string): Promise<WebhookActionResult> {
  const ctx = await admin(slug)
  const r = await sendTestWebhook(ctx.institution.id, id)
  if (!r) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(ctx.userId, 'warn_webhook_test_sent', { orgId: ctx.institution.id, subscriptionId: id, ok: r.ok, statusCode: r.status })
  revalidatePath(`/i/${slug}`, 'layout')
  return r.ok
    ? { ok: true, message: `Test delivered (your server answered ${r.status}).` }
    : { ok: false, message: `The test did not go through: ${r.error ?? 'no answer'}. Check the address and that your server answers 2xx to a POST.` }
}

export async function setWarnWebhookActiveAction(slug: string, id: string, active: boolean): Promise<WebhookActionResult> {
  const ctx = await admin(slug)
  if (!(await setWebhookActive(ctx.institution.id, id, active))) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(ctx.userId, active ? 'warn_webhook_enabled' : 'warn_webhook_disabled', { orgId: ctx.institution.id, subscriptionId: id })
  await recordInstitutionAudit(ctx, 'warn_webhook.toggled', { type: 'warn_webhook', id, detail: { active } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: active ? 'Turned on. New notices from now on will be sent.' : 'Turned off. Nothing is sent until you turn it back on.' }
}

export async function deleteWarnWebhookAction(slug: string, id: string): Promise<WebhookActionResult> {
  const ctx = await admin(slug)
  if (!(await deleteWebhook(ctx.institution.id, id))) return { ok: false, message: 'That webhook was not found. Reload the page.' }
  captureServerEvent(ctx.userId, 'warn_webhook_deleted', { orgId: ctx.institution.id, subscriptionId: id })
  await recordInstitutionAudit(ctx, 'warn_webhook.deleted', { type: 'warn_webhook', id })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Deleted, with its delivery log.' }
}
