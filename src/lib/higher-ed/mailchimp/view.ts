// What Admin > Roster shows for the Mailchimp connection (MailchimpPanel).

import 'server-only'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '../access'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import type { MailchimpView } from '@/components/higher-ed/MailchimpPanel'

export async function mailchimpView(ctx: WorkspaceContext): Promise<MailchimpView> {
  if (ctx.institution.isDemo || ctx.units?.length) return { state: 'off' }
  const conn = await prisma.institutionMailchimpConnection.findUnique({
    where: { institutionId: ctx.institution.id },
    select: { dataCenter: true, listName: true, affiliation: true, connectedBy: true, connectedAt: true, lastSyncAt: true, lastError: true, status: true },
  })
  if (!institutionEntitlements({ plan: ctx.institution.plan }).crmExchange && !conn) {
    return { state: 'locked', reason: 'Connecting Mailchimp is part of the paid plan. Until then, upload roster files above.' }
  }
  if (!conn) return { state: 'disconnected' }
  return {
    state: 'connected',
    dataCenter: conn.dataCenter,
    listName: conn.listName,
    affiliation: conn.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM',
    connectedBy: conn.connectedBy,
    connectedAt: conn.connectedAt.toISOString(),
    lastSyncAt: conn.lastSyncAt?.toISOString() ?? null,
    lastError: conn.lastError,
    needsReconnect: conn.status !== 'CONNECTED',
  }
}
