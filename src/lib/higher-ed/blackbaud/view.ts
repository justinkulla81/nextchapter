// What Admin > Roster shows for the Raiser's Edge NXT connection (BlackbaudPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { BlackbaudView } from '@/components/higher-ed/BlackbaudPanel'
import { blackbaudAppId, blackbaudConfigured } from './client'
import { readSettings } from './settings'
import { codeTables } from './sync'

export async function blackbaudView(ctx: WorkspaceContext): Promise<BlackbaudView> {
  // Off until NextChapter's Blackbaud application is set up; a workforce organization or one school's admin never sees it.
  if (!blackbaudConfigured() || ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const startHref = `/api/auth/blackbaud/start?slug=${encodeURIComponent(ctx.institution.slug)}`
  const conn = await prisma.institutionCrmConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { environmentName: true, environmentId: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true, settings: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Raiser’s Edge is part of the paid plan. Until then, upload roster and gift files above.' }
  }
  if (!conn) return { state: 'disconnected', appId: blackbaudAppId() ?? '', startHref }
  const needsReconnect = conn.status !== 'CONNECTED'
  const codes = needsReconnect ? { error: 'Reconnect Raiser’s Edge to load its note types.' } : await codeTables(ctx.institution.id)
  return {
    state: 'connected',
    startHref,
    environment: conn.environmentName ?? conn.environmentId,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect,
    settings: readSettings(conn.settings),
    noteTypes: 'error' in codes ? [] : codes.noteTypes,
    solicitCodes: 'error' in codes ? [] : codes.solicitCodes,
    codesError: 'error' in codes ? codes.error : null,
  }
}
