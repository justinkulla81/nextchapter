// Talent Hub › Market › AI and your workforce (One Louisville, 2026-12-21): how much of the region's white-collar work AI already
// touches, its largest occupations with their exposure and open jobs, open jobs asking for AI skills and their posted pay. Stored
// figures and cached tables only (src/lib/workforce/ai-retraining-data.ts). The same section sits in Reports › Market tracker.

import { MapPin } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { EmptyState } from '@/components/ui/empty-state'
import { AiWorkforceSection } from '@/components/workforce/AiWorkforceSection'
import { loadAiWorkforce } from '@/lib/workforce/ai-retraining-data'

export async function HubAiWorkforce({ ctx }: { ctx: WorkspaceContext; searchParams: unknown; base: string }) {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { profile: true, enabledFeatures: true, orgType: true } })
  const data = await loadAiWorkforce(inst).catch(() => null)
  if (!data) return <EmptyState icon={MapPin} title="Set your region to see AI and your workforce" description="We read your metro’s jobs by occupation and its open jobs. Set your city on Reports › Kept in region, and this page fills in." />
  return <AiWorkforceSection data={data} />
}
