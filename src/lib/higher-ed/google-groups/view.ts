// What Admin > Roster shows for the Google Workspace group connection (GoogleGroupsPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { GoogleGroupsView } from '@/components/higher-ed/GoogleGroupsPanel'

export async function googleGroupsView(ctx: WorkspaceContext): Promise<GoogleGroupsView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionGoogleGroupConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { serviceAccount: true, adminEmail: true, groupKey: true, groupName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Google Workspace is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    serviceAccount: conn.serviceAccount,
    adminEmail: conn.adminEmail,
    groupKey: conn.groupKey,
    groupName: conn.groupName,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
