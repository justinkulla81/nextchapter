// What Admin > Roster shows for the Constant Contact connection (ConstantContactPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { ConstantContactView } from '@/components/higher-ed/ConstantContactPanel'
import { redirectUri } from './client'

export async function constantContactView(ctx: WorkspaceContext): Promise<ConstantContactView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionConstantContactConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { clientId: true, listName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Constant Contact is part of the paid plan. Until then, upload roster files above.' }
  }
  const redirect = redirectUri()
  if (!conn) return { state: 'disconnected', redirectUri: redirect }
  if (conn.status === 'PENDING') return { state: 'pending', redirectUri: redirect, clientId: conn.clientId }
  return {
    state: 'connected',
    redirectUri: redirect,
    clientId: conn.clientId,
    listName: conn.listName,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
