'use server'

// Rapid response onboarding, staff side (owner brief, 2026-12-21): preview and send the employer's roster, and remind people
// who have not started. Open to admins, the full colleague seat and the "Rapid response team" preset (canOnboardRoster).

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { MAX_ROSTER_PER_SEND, type RosterRow } from '@/lib/workforce/bulk-invite'
import { canOnboardRoster } from '@/lib/workforce/rapid-onboarding-shared'
import { inviteRoster, previewRoster, sendReminders } from '@/lib/workforce/rapid-onboarding'

type Result = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[] }
// The two places an offer's staff page lives: Talent Hub › Layoff seats (workforce orgs) and Workforce board › Rapid response.
type RapidWorkspace = 'hub' | 'workforce'
const WORKSPACES: RapidWorkspace[] = ['hub', 'workforce']
const NO_ACCESS = 'Only an administrator, a full colleague or the rapid response team can onboard a roster.'

async function staff(slug: string, ws: string) {
  const workspace = WORKSPACES.includes(ws as RapidWorkspace) ? (ws as RapidWorkspace) : 'hub'
  const ctx = await requireWorkspace(slug, workspace, { write: true })
  return canOnboardRoster(ctx.tokens, ctx.readOnly) ? ctx : null
}

export async function previewRapidRoster(slug: string, ws: string, id: string, text: string): Promise<{ rows: RosterRow[]; error?: string }> {
  const ctx = await staff(slug, ws)
  if (!ctx) return { rows: [], error: NO_ACCESS }
  if (text.length > 400_000) return { rows: [], error: 'That list is too long. Send up to 500 people at a time.' }
  return previewRoster(ctx.institution.id, id, text)
}

export async function inviteRapidRoster(slug: string, ws: string, id: string, text: string): Promise<Result> {
  const ctx = await staff(slug, ws)
  if (!ctx) return { error: NO_ACCESS }
  if (text.length > 400_000) return { error: `Send up to ${MAX_ROSTER_PER_SEND} people at a time. Split the list and send the rest next.` }
  const r = await inviteRoster({ institutionId: ctx.institution.id, id, text, createdBy: ctx.userId })
  if (r.error) return { error: r.error }
  captureServerEvent(ctx.userId, 'rapid_roster_invited', { rapidResponseId: id, institutionId: ctx.institution.id, count: r.sent, skipped: r.skipped, rows: r.rows, demo: r.demo })
  revalidatePath(`/i/${slug}`, 'layout')
  const skipped = r.skipped ? ` ${r.skipped.toLocaleString()} skipped, for the reasons in the preview.` : ''
  return {
    ok: r.sent > 0,
    message: r.sent
      ? `${r.demo ? 'Recorded' : 'Sent'} ${r.sent.toLocaleString()} invitation${r.sent === 1 ? '' : 's'}${r.demo ? ' (a demo organization emails no one)' : ''}. Each person gets a personal link that starts their account with the layoff filled in.${skipped}`
      : undefined,
    error: r.sent ? undefined : 'No invitation went out. Check the preview for why.',
  }
}

/** A reminder to the people given (or everyone not started), never more than one per person per 7 days. */
export async function remindRapid(slug: string, ws: string, id: string, memberIds: string[] | null): Promise<Result> {
  const ctx = await staff(slug, ws)
  if (!ctx) return { error: NO_ACCESS }
  const r = await sendReminders({ institutionId: ctx.institution.id, id, memberIds: memberIds ?? undefined, createdBy: ctx.userId })
  if (r.error) return { error: r.error }
  captureServerEvent(ctx.userId, 'rapid_reminder_sent', { rapidResponseId: id, institutionId: ctx.institution.id, count: r.sent, throttled: r.throttled, single: !!memberIds && memberIds.length === 1 })
  revalidatePath(`/i/${slug}`, 'layout')
  if (!r.sent) return { error: r.throttled ? 'Everyone here was emailed in the last 7 days. Try again after a week.' : 'No one is waiting for a reminder.' }
  return { ok: true, message: `Reminded ${r.sent.toLocaleString()}${r.throttled ? `; ${r.throttled.toLocaleString()} emailed in the last 7 days wait until next week` : ''}.` }
}
