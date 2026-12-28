'use server'

// Settings › Features (owner, 2026-12-22): an administrator switches one of the workforce portal's features on or off
// (src/lib/workforce/portal-features.ts). One small read and one write of Institution.enabledFeatures.

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { orgKindOf } from '@/lib/higher-ed/workspaces'
import { isPortalFeature, withPortalFeature, PORTAL_FEATURES } from '@/lib/workforce/portal-features'
import { WorkspaceAccessError } from '@/lib/higher-ed/resolve'
import { withSimpleView } from '@/lib/workforce/simple-view'

export async function setPortalFeature(slug: string, feature: string, on: boolean): Promise<{ ok?: true; error?: string; message?: string }> {
  if (!isPortalFeature(feature)) return { error: 'That feature does not exist. Reload the page and try again.' }
  let ctx
  try {
    ctx = await requireWorkspace(slug, 'admin', { write: true })
  } catch (e) {
    if (e instanceof WorkspaceAccessError) return { error: 'This demo is read-only, so switches do not change here. They work in your real account.' }
    throw e
  }
  if (ctx.institution.isDemo) return { error: 'This demo is read-only, so switches do not change here. They work in your real account.' }
  if (!ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only an administrator can switch features. Ask the director on your account.' }
  if (orgKindOf(ctx.institution.orgType) !== 'workforce') return { error: 'These switches are for workforce organizations.' }
  const row = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  await prisma.institution.update({ where: { id: ctx.institution.id }, data: { enabledFeatures: withPortalFeature(row.enabledFeatures, feature, on) as object } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${PORTAL_FEATURES[feature].label} is ${on ? 'on' : 'off'}.` }
}

/** Settings › Features › Simple view (src/lib/workforce/simple-view.ts): the navigation hides pages with nothing of yours on them. */
export async function setSimpleView(slug: string, on: boolean): Promise<{ ok?: true; error?: string; message?: string }> {
  let ctx
  try {
    ctx = await requireWorkspace(slug, 'admin', { write: true })
  } catch (e) {
    if (e instanceof WorkspaceAccessError) return { error: 'This demo is read-only, so Simple view does not change here. It works in your real account.' }
    throw e
  }
  if (ctx.institution.isDemo) return { error: 'This demo is read-only, so Simple view does not change here. It works in your real account.' }
  if (!ctx.tokens.has('INSTITUTION_ADMIN')) return { error: 'Only an administrator can change Simple view. Ask the director on your account.' }
  if (orgKindOf(ctx.institution.orgType) !== 'workforce') return { error: 'Simple view is for workforce organizations.' }
  const row = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { enabledFeatures: true } })
  await prisma.institution.update({ where: { id: ctx.institution.id }, data: { enabledFeatures: withSimpleView(row.enabledFeatures, on) as object } })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'Simple view is on: pages with nothing of yours are out of the menu.' : 'Simple view is off: every page is back in the menu.' }
}
