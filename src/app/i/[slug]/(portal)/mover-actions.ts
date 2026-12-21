'use server'

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { isMoverStaff } from '@/lib/workforce/move-staff'
import { isRecruitedRule } from '@/lib/workforce/move-verification'
import { requestEmployerConfirmation, saveMoveSettings } from '@/lib/workforce/move-verification-data'

// Workforce Hub › Reports › Movers: the employer confirmation goes out by itself when a person answers; staff can resend it once,
// turn check-ins on or off, and choose which level counts as a recruited household. Staff with write access only.

export type MoverActionResult = { ok?: boolean; message?: string; error?: string } | undefined

export async function askEmployerToConfirm(slug: string, memberId: string): Promise<MoverActionResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!isMoverStaff(ctx)) return { error: 'Only your organization’s staff can resend an employer confirmation.' }
  const r = await requestEmployerConfirmation({ institutionId: ctx.institution.id, memberId, requestedBy: ctx.email ?? ctx.userId, distinctId: ctx.userId })
  if (!r.ok) return { error: r.error }
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: r.demo ? 'Recorded. This is a demo, so no email went out.' : 'Sent. The employer gets one email with three one-click answers.' }
}

export async function saveMoverSettings(slug: string, patch: { on?: boolean; recruited?: string }): Promise<MoverActionResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!isMoverStaff(ctx)) return { error: 'Only your organization’s staff can change this.' }
  const next = await saveMoveSettings(ctx.institution.id, {
    ...(typeof patch.on === 'boolean' ? { on: patch.on } : {}),
    ...(isRecruitedRule(patch.recruited) ? { recruited: patch.recruited } : {}),
  })
  captureServerEvent(ctx.userId, 'mover_settings_saved', { institutionId: ctx.institution.id, on: next.on, recruited: next.recruited })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Saved.' }
}
