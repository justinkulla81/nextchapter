'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { forgetOrgPolicy } from '@/lib/ai-spend/user-scope'

export type BudgetFormState = { ok?: string; error?: string } | undefined

// Set an organization's included monthly AI budget (the base its members' AI calls draw from; $300 by default). What happens
// past it (lighter model, or approved overage) is the organization's own choice on its "Budget and usage" page. Takes effect
// within 5 minutes (each server caches it that long). Needs the AiOrgBudget table (prisma/manual/2026-12-21-ai-call-ledger.sql).
export async function setOrgAiBudget(_prev: BudgetFormState, formData: FormData): Promise<BudgetFormState> {
  const admin = await requireAdmin()
  const org = String(formData.get('org') ?? '').trim()
  const usd = Number(String(formData.get('monthlyUsd') ?? '').trim())
  if (!org) return { error: 'Enter the organization’s slug.' }
  if (!Number.isFinite(usd) || usd < 0 || usd > 100_000) return { error: 'Enter a monthly budget in dollars, from 0 to 100,000. Your entry is still in the box.' }
  const inst = await prisma.institution.findFirst({ where: { OR: [{ id: org }, { slug: org }] }, select: { id: true, name: true } })
  if (!inst) return { error: `No organization has the slug “${org}”. Check it on the Organizations page.` }
  try {
    await prisma.$executeRaw`INSERT INTO "AiOrgBudget" ("institutionId", "monthlyUsd", "updatedBy", "updatedAt") VALUES (${inst.id}, ${usd}, ${admin.email ?? admin.id}, now())
      ON CONFLICT ("institutionId") DO UPDATE SET "monthlyUsd" = EXCLUDED."monthlyUsd", "updatedBy" = EXCLUDED."updatedBy", "updatedAt" = now()`
  } catch (error) {
    console.error('setOrgAiBudget failed:', error)
    return { error: 'The budget could not be saved: the AiOrgBudget table is not in the database yet. Apply prisma/manual/2026-12-21-ai-call-ledger.sql.' }
  }
  forgetOrgPolicy(inst.id)
  captureServerEvent(admin.id, 'ai_org_budget_set', { orgId: inst.id, monthlyUsd: usd })
  revalidatePath('/support/admin/ai-spend')
  return { ok: `${inst.name}: $${usd.toLocaleString('en-US')} a month included. Every server uses it within 5 minutes.` }
}
