// What Admin > Roster shows for the Moodle connection (MoodlePanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { MoodleView } from '@/components/higher-ed/MoodlePanel'

export async function moodleView(ctx: WorkspaceContext): Promise<MoodleView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionMoodleConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { baseUrl: true, cohortName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Moodle is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    baseUrl: conn.baseUrl,
    cohortName: conn.cohortName,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
