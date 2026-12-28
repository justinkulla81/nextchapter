// What Admin > Roster shows for the Canvas connection (CanvasPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { CanvasView } from '@/components/higher-ed/CanvasPanel'
import { redirectUri } from './client'

export async function canvasView(ctx: WorkspaceContext): Promise<CanvasView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionCanvasConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { host: true, clientId: true, canvasUser: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Canvas is part of the paid plan. Until then, upload roster files above.' }
  }
  const redirect = redirectUri()
  if (!conn) return { state: 'disconnected', redirectUri: redirect }
  if (conn.status === 'PENDING') return { state: 'pending', redirectUri: redirect, host: conn.host, clientId: conn.clientId }
  return {
    state: 'connected',
    redirectUri: redirect,
    host: conn.host,
    clientId: conn.clientId,
    canvasUser: conn.canvasUser,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
