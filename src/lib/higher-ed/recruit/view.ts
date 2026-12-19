// What Admin > Roster shows for the Ellucian CRM Recruit connection (RecruitPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { RecruitView } from '@/components/higher-ed/RecruitPanel'

export async function recruitView(ctx: WorkspaceContext): Promise<RecruitView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionRecruitConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { auth: true, envUrl: true, adfsHost: true, tenantId: true, clientId: true, viewTable: true, viewName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Recruit is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    auth: conn.auth === 'ENTRA' ? 'ENTRA' : 'ADFS',
    envUrl: conn.envUrl,
    adfsHost: conn.adfsHost,
    tenantId: conn.tenantId,
    clientId: conn.clientId,
    viewTable: conn.viewTable === 'opportunity' ? 'opportunity' : 'contact',
    viewName: conn.viewName,
    affiliation: conn.affiliation === 'ALUM' ? 'ALUM' : 'STUDENT',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
