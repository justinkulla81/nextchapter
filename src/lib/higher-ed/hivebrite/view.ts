// What Admin > Roster shows for the Hivebrite connection (HivebritePanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { HivebriteView } from '@/components/higher-ed/HivebritePanel'

export async function hivebriteView(ctx: WorkspaceContext): Promise<HivebriteView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionHivebriteConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { zone: true, clientId: true, members: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true, cursorPage: true, syncedThrough: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Hivebrite is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    zone: conn.zone,
    clientId: conn.clientId,
    members: conn.members,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
    // The first full read is still running when no pass has completed yet.
    firstReadDone: !!conn.syncedThrough,
  }
}
