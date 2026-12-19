// What Admin > Roster shows for the Ellucian connection (EllucianPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { EllucianView } from '@/components/higher-ed/EllucianPanel'
import { readCursor, readSettings } from './settings'

export async function ellucianView(ctx: WorkspaceContext): Promise<EllucianView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionEllucianConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { region: true, system: true, personFilter: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastFullSyncAt: true, lastError: true, status: true, settings: true, cursor: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Banner or Colleague is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    region: conn.region,
    system: conn.system === 'BANNER' ? 'BANNER' : 'COLLEAGUE',
    personFilter: conn.personFilter,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastFullSyncAt: conn.lastFullSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
    settings: readSettings(conn.settings),
    phase: readCursor(conn.cursor).phase,
  }
}
