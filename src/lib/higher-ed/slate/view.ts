// What Admin > Roster shows for the Slate connection (SlatePanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { SlateView } from '@/components/higher-ed/SlatePanel'
import { readSettings } from './settings'

export async function slateView(ctx: WorkspaceContext): Promise<SlateView> {
  // A demo college or one school's admin never sees it (the connection covers the whole institution).
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionSlateConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { host: true, giftsUrl: true, importUrl: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true, settings: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Slate is part of the paid plan. Until then, upload roster and gift files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    host: conn.host,
    hasGifts: !!conn.giftsUrl,
    hasImport: !!conn.importUrl,
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
    settings: readSettings(conn.settings),
  }
}
