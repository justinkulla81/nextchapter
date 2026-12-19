// What Admin > Roster shows for the Reach / Raise (Dynamics 365) connection (DataversePanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { DataverseView } from '@/components/higher-ed/DataversePanel'

export async function dataverseView(ctx: WorkspaceContext): Promise<DataverseView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionDataverseConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { product: true, envUrl: true, tenantId: true, clientId: true, viewName: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Reach or Raise is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    product: conn.product,
    envUrl: conn.envUrl,
    tenantId: conn.tenantId,
    clientId: conn.clientId,
    viewName: conn.viewName,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
