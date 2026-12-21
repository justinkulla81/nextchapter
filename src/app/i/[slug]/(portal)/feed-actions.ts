'use server'

import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { dismissOrgNotification, markOrgNotificationsRead, restoreOrgNotification } from '@/lib/notifications/org-notifications'

// The "What's happening" feed's writes (src/components/org-feed). Read and dismissed are shared by the organization's staff.
// A demo guest's clicks change only their own screen: the shared demo stays as it is for the next visitor.

export type FeedActionResult = { ok: true; changed: number } | { ok: false; error: string }

export async function markAllOrgFeedRead(slug: string): Promise<FeedActionResult> {
  const ctx = await requireWorkspace(slug, 'hub')
  if (ctx.readOnly) return { ok: true, changed: 0 }
  try {
    const changed = await markOrgNotificationsRead(ctx.institution.id)
    captureServerEvent(ctx.userId, 'org_notifications_marked_read', { institutionId: ctx.institution.id, changed, scope: 'all' })
    return { ok: true, changed }
  } catch {
    return { ok: false, error: 'Could not mark them read. Try again in a moment.' }
  }
}

export async function markOrgFeedItemRead(slug: string, id: string): Promise<FeedActionResult> {
  const ctx = await requireWorkspace(slug, 'hub')
  if (ctx.readOnly || typeof id !== 'string' || id.length > 40) return { ok: true, changed: 0 }
  try {
    return { ok: true, changed: await markOrgNotificationsRead(ctx.institution.id, [id]) }
  } catch {
    return { ok: false, error: 'Could not mark it read.' }
  }
}

export async function dismissOrgFeedItem(slug: string, id: string): Promise<FeedActionResult> {
  const ctx = await requireWorkspace(slug, 'hub')
  if (typeof id !== 'string' || id.length > 40) return { ok: false, error: 'That update was not found.' }
  if (ctx.readOnly) return { ok: true, changed: 0 }
  try {
    const done = await dismissOrgNotification(ctx.institution.id, id)
    return { ok: true, changed: done ? 1 : 0 }
  } catch {
    return { ok: false, error: 'Could not dismiss it. Try again in a moment.' }
  }
}

export async function restoreOrgFeedItem(slug: string, id: string): Promise<FeedActionResult> {
  const ctx = await requireWorkspace(slug, 'hub')
  if (typeof id !== 'string' || id.length > 40) return { ok: false, error: 'That update was not found.' }
  if (ctx.readOnly) return { ok: true, changed: 0 }
  try {
    return { ok: true, changed: (await restoreOrgNotification(ctx.institution.id, id)) ? 1 : 0 }
  } catch {
    return { ok: false, error: 'Could not bring it back. Try again in a moment.' }
  }
}
