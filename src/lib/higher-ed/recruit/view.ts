// What Admin > Roster shows for an Ellucian CRM connection, Recruit or CRM Advance (RecruitPanel).

import 'server-only'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { RecruitView } from '@/components/higher-ed/RecruitPanel'
import { ELLUCIAN_CRM, type EllucianCrmProduct } from './products'
import { crmConnections } from './sync'

export async function ellucianCrmView(product: EllucianCrmProduct, ctx: WorkspaceContext): Promise<RecruitView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await crmConnections(product).findUnique({
    where: { institutionId: ctx.institution.id },
    select: { auth: true, envUrl: true, adfsHost: true, tenantId: true, clientId: true, viewTable: true, viewName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: `Connecting ${ELLUCIAN_CRM[product].name} is part of the paid plan. Until then, upload roster files above.` }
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
    affiliation: conn.affiliation === 'ALUM' || conn.affiliation === 'STUDENT' ? conn.affiliation : ELLUCIAN_CRM[product].defaultAffiliation,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}

export const recruitView = (ctx: WorkspaceContext) => ellucianCrmView('RECRUIT', ctx)
export const advanceView = (ctx: WorkspaceContext) => ellucianCrmView('ADVANCE', ctx)
