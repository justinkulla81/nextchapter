'use server'

// Admin › Budget and usage: the organization's choice for AI use past its included budget (src/lib/ai-spend/org-pool.ts).
// Only the organization's admin (INSTITUTION_ADMIN, whole organization) changes it.

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { OVERAGE_BLOCK_CHOICES, type AiBudgetMode } from '@/lib/ai-spend/org-pool'
import { forgetOrgPolicy } from '@/lib/ai-spend/user-scope'
import { canChangeAiBudget } from '@/lib/ai-spend/budget-access'

export type AiBudgetFormState = { ok?: string; error?: string } | undefined

export async function setAiBudgetMode(slug: string, mode: AiBudgetMode, overageBlocks: number): Promise<AiBudgetFormState> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!canChangeAiBudget(ctx)) return { error: 'Only your organization’s admin can change this. Ask them, or ask NextChapter to make you an admin.' }
  if (mode !== 'lock' && mode !== 'overage') return { error: 'Pick Lock to budget or Allow overage.' }
  const blocks = mode === 'overage' ? overageBlocks : 0
  if (mode === 'overage' && !(OVERAGE_BLOCK_CHOICES as readonly number[]).includes(blocks)) return { error: `Pick ${OVERAGE_BLOCK_CHOICES.join(', ')} blocks.` }
  const row = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  await prisma.institution.update({
    where: { id: ctx.institution.id },
    data: { enabledFeatures: { ...((row.enabledFeatures ?? {}) as Record<string, unknown>), aiBudget: { mode, overageBlocks: blocks, setBy: ctx.email ?? ctx.userId, setAt: new Date().toISOString() } } },
    select: { id: true },
  })
  forgetOrgPolicy(ctx.institution.id)
  captureServerEvent(ctx.userId, 'ai_budget_mode_set', { orgId: ctx.institution.id, mode, overageBlocks: blocks })
  await recordInstitutionAudit(ctx, 'ai_budget.mode_set', { type: 'institution', id: ctx.institution.id, detail: { mode, overageBlocks: blocks } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: mode === 'lock' ? 'Locked to budget. Past it, AI help uses the lighter model.' : `Overage allowed: up to ${blocks} block${blocks === 1 ? '' : 's'} this month and each month after, until you change it.` }
}
