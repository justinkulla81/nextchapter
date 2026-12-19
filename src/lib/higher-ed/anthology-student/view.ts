// What Admin > Roster shows for the Anthology Student connection (AnthologyStudentPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { AnthologyStudentView } from '@/components/higher-ed/AnthologyStudentPanel'

export async function anthologyStudentView(ctx: WorkspaceContext): Promise<AnthologyStudentView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionAnthologyStudentConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { apiRoot: true, filter: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Anthology Student is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    apiRoot: conn.apiRoot,
    filter: conn.filter,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
