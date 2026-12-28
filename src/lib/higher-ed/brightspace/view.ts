// What Admin > Roster shows for the Brightspace connection (BrightspacePanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { BrightspaceView } from '@/components/higher-ed/BrightspacePanel'
import { redirectUri } from './client'

export async function brightspaceView(ctx: WorkspaceContext): Promise<BrightspaceView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionBrightspaceConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { host: true, clientId: true, roleName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Brightspace is part of the paid plan. Until then, upload roster files above.' }
  }
  const redirect = redirectUri()
  if (!conn) return { state: 'disconnected', redirectUri: redirect }
  const saved = { redirectUri: redirect, host: conn.host, clientId: conn.clientId, roleName: conn.roleName, affiliation: conn.affiliation === 'STUDENT' ? ('STUDENT' as const) : ('ALUM' as const) }
  if (conn.status === 'PENDING') return { state: 'pending', ...saved }
  return {
    state: 'connected',
    ...saved,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
