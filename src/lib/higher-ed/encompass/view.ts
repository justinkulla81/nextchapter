// What Admin > Roster shows for the Anthology Encompass connection (EncompassPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { EncompassView } from '@/components/higher-ed/EncompassPanel'
import { readColumnMap } from './sync'

const LABEL = { email: 'email', firstName: 'first name', lastName: 'last name', classYear: 'class year', deceased: 'deceased', degree: 'degree', major: 'major' } as const

export async function encompassView(ctx: WorkspaceContext): Promise<EncompassView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionEncompassConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { region: true, columns: true, syncedThrough: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Encompass is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  const map = readColumnMap(conn.columns)
  return {
    state: 'connected',
    region: conn.region,
    columns: map ? (Object.entries(map) as [keyof typeof LABEL, string | null][]).filter(([, v]) => v).map(([k, v]) => `${LABEL[k]} from ${v}`) : [],
    syncedThrough: conn.syncedThrough?.toISOString() ?? null,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
