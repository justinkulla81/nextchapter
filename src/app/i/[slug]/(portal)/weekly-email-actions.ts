'use server'

// Admin › Overview › Monday email: turn the "what changed" email on or off, and send a preview to yourself now.
// Admins only, whole organization only, economic development organizations only.

import { revalidatePath } from 'next/cache'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireWorkspace, WorkspaceAccessError } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { sendOrgWeeklyPreview } from '@/lib/workforce/weekly-email-data'

export type WeeklyEmailResult = { ok: boolean; message: string }

async function admin(slug: string) {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) throw new WorkspaceAccessError(`Whole-organization setting at ${slug}`)
  if (!ctx.tokens.has('INSTITUTION_ADMIN')) throw new WorkspaceAccessError(`Admins only at ${slug}`)
  if (ctx.institution.orgType !== 'ECONOMIC_DEVELOPMENT') throw new WorkspaceAccessError(`Monday email is for economic development organizations (${slug})`)
  return ctx
}

export async function setWeeklyEmailAction(slug: string, on: boolean): Promise<WeeklyEmailResult> {
  const ctx = await admin(slug)
  // One key set in place, so a setting another screen saves at the same moment is kept.
  await prisma.$executeRaw(Prisma.sql`
    UPDATE "Institution" SET "enabledFeatures" = jsonb_set(coalesce("enabledFeatures", '{}'::jsonb), '{weeklyEmail}', ${on ? 'true' : 'false'}::jsonb, true)
    WHERE id = ${ctx.institution.id}`)
  captureServerEvent(ctx.userId, on ? 'org_weekly_email_enabled' : 'org_weekly_email_disabled', { orgId: ctx.institution.id, orgSlug: slug })
  await recordInstitutionAudit(ctx, 'weekly_email.toggled', { type: 'institution', id: ctx.institution.id, detail: { on } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'On. Your admins get it Monday morning.' : 'Off. No Monday email until you turn it back on.' }
}

export async function sendWeeklyEmailPreviewAction(slug: string): Promise<WeeklyEmailResult> {
  const ctx = await admin(slug)
  if (!ctx.email) return { ok: false, message: 'Your login has no email address to send the preview to.' }
  const r = await sendOrgWeeklyPreview(ctx.institution.id, { id: ctx.userId, email: ctx.email })
  captureServerEvent(ctx.userId, 'org_weekly_email_preview_requested', { orgId: ctx.institution.id, orgSlug: slug, ok: r.ok, decision: r.ok ? r.email.decision.kind : null })
  return r.ok ? { ok: true, message: `Sent to ${ctx.email}. It opens with: ${r.email.headline}.` } : { ok: false, message: r.reason }
}
