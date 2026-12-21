'use server'

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { cleanBoardHost } from '@/lib/regions/board-domain'
import { checkBoardDomain } from '@/lib/regions/board-domain-vercel'
import { hostTakenByOther, readBoardDomainFor, writeBoardDomain } from '@/lib/regions/board-domain-server'
import { regionForOrg } from '@/lib/regions/region-org'
import { heldFeatureOn } from '@/lib/workforce/held-features'

export type BoardDomainState = { ok?: boolean; message?: string; error?: string } | undefined

const WHOLE_ORG_ONLY = 'Only the whole organization’s administrator can change this. Ask them, or NextChapter.'

// Admin › Branding › Your board's own address. The admin enters the hostname; NextChapter connects it to the site (an admin's click on
// /support/admin/institutions), so nothing is added to our hosting from here.
export async function requestBoardDomain(slug: string, _prev: BoardDomainState, formData: FormData): Promise<BoardDomainState> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: WHOLE_ORG_ONLY }
  const cleaned = cleanBoardHost(String(formData.get('host') ?? ''))
  if ('error' in cleaned) return { error: cleaned.error }
  const current = await readBoardDomainFor(ctx.institution.id)
  if (!current) return { error: 'This organization was not found.' }
  // On hold (src/lib/workforce/held-features.ts): NextChapter sets the address up unless the organization has self-serve turned on.
  if (!heldFeatureOn(current.enabledFeatures, 'boardDomainSelfServe') && !current.domain) return { error: 'Ask NextChapter to set up your own address: email support@launchyournextchapter.com.' }
  if (!regionForOrg(current.enabledFeatures)) return { error: 'Your organization has no region board yet. Ask NextChapter to set one up first.' }
  if (current.domain && current.domain.status !== 'requested') return { error: `${current.domain.host} is already connected. To change it, email support@launchyournextchapter.com.` }
  if (await hostTakenByOther(ctx.institution.id, cleaned.host)) return { error: 'Another organization already uses that address.' }
  await writeBoardDomain(ctx.institution.id, { host: cleaned.host, status: 'requested', requestedAt: new Date().toISOString() })
  captureServerEvent(ctx.userId, 'board_domain_requested', { institutionId: ctx.institution.id, host: cleaned.host, replaced: current.domain?.host ?? null })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Saved. NextChapter connects ${cleaned.host} within one working day; then add the DNS record shown here.` }
}

export async function cancelBoardDomain(slug: string): Promise<BoardDomainState> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (ctx.units?.length) return { error: WHOLE_ORG_ONLY }
  const current = await readBoardDomainFor(ctx.institution.id)
  if (!current?.domain) return { ok: true }
  if (current.domain.status !== 'requested') return { error: 'This address is already connected. To remove it, email support@launchyournextchapter.com.' }
  await writeBoardDomain(ctx.institution.id, null)
  captureServerEvent(ctx.userId, 'board_domain_cancelled', { institutionId: ctx.institution.id, host: current.domain.host })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Removed.' }
}

/** Ask Vercel whether the DNS record is in place yet (read-only on our hosting). */
export async function recheckBoardDomain(slug: string): Promise<BoardDomainState> {
  const ctx = await requireWorkspace(slug, 'admin')
  const current = await readBoardDomainFor(ctx.institution.id)
  const d = current?.domain
  if (!d) return { error: 'No address is saved yet.' }
  if (d.status === 'requested') return { error: 'NextChapter has not connected this address yet. It will, within one working day.' }
  const r = await checkBoardDomain(d.host)
  const now = new Date().toISOString()
  await writeBoardDomain(ctx.institution.id, { ...d, status: r.status === 'requested' ? 'requested' : r.status, checkedAt: now, cnameTarget: r.cnameTarget ?? d.cnameTarget ?? null, txt: r.txt ?? null, error: r.error ?? null, verifiedAt: r.verified ? (d.verifiedAt ?? now) : null })
  captureServerEvent(ctx.userId, 'board_domain_checked', { institutionId: ctx.institution.id, host: d.host, status: r.status, by: 'org' })
  revalidatePath(`/i/${slug}`, 'layout')
  return r.verified ? { ok: true, message: `${d.host} is live.` } : { ok: true, message: r.error ?? 'The DNS record is not showing yet. DNS changes can take up to a few hours.' }
}
