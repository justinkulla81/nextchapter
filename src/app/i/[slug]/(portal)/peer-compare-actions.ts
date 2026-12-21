'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { readProfile } from '@/lib/higher-ed/profile'
import { recordInstitutionAudit } from '@/lib/higher-ed/partner-audit'
import { getMetroStats, ownMetroFor } from '@/lib/workforce/peer-compare-data'
import { MAX_METRO_PEERS, pickPeers, validPeers } from '@/lib/workforce/peer-compare'

// Talent Hub › Compare with peers: the metros an organization compares itself with (Institution.profile.metroPeers). The first
// change starts from the suggested peers, so removing one keeps the rest; resetting clears the list and the suggestion returns.
// The weekly peer alert (src/lib/workforce/peer-alerts.ts) watches the same metros.

type Result = { error?: string; message?: string }

async function context(slug: string) {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  if (ctx.readOnly) return { error: 'This seat is read-only.' } as const
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { profile: true, enabledFeatures: true } })
  const fig = await getMetroStats()
  if (!fig?.metros.length) return { error: 'The metro figures are being rebuilt. Try again in an hour.' } as const
  const own = await ownMetroFor(inst, fig.metros)
  if (!own) return { error: 'Set your city on Talent Hub › Kept in region first, so we know which metro is yours.' } as const
  const profile = readProfile(inst.profile)
  const known = new Set(fig.metros.map((m) => m.cbsa))
  const chosen = validPeers(profile.metroPeers, known, own.cbsa)
  const current = chosen.length ? chosen : pickPeers(own, fig.metros).map((m) => m.cbsa)
  return { ctx, profile, own, metros: fig.metros, current } as const
}

async function save(slug: string, institutionId: string, profile: ReturnType<typeof readProfile>, metroPeers: string[]) {
  const next = { ...profile, metroPeers } as unknown as Prisma.InputJsonObject
  await prisma.institution.update({ where: { id: institutionId }, data: { profile: next } })
  revalidatePath(`/i/${slug}`, 'layout')
}

export async function addMetroPeer(slug: string, _prev: Result | undefined, formData: FormData): Promise<Result> {
  const c = await context(slug)
  if ('error' in c) return { error: c.error }
  const name = String(formData.get('metro') ?? '').trim().toLowerCase()
  if (!name) return { error: 'Type a metro name and pick it from the list.' }
  const hit = c.metros.find((m) => m.fullName.replace(/ (Metro|Micro) Area$/, '').toLowerCase() === name) ?? c.metros.find((m) => m.fullName.toLowerCase().startsWith(name))
  if (!hit) return { error: 'No metro by that name. Pick one from the list as you type.' }
  if (hit.cbsa === c.own.cbsa) return { error: 'That is your own metro.' }
  if (c.current.includes(hit.cbsa)) return { message: `${hit.name} is already in your comparison.` }
  if (c.current.length >= MAX_METRO_PEERS) return { error: `You can compare with up to ${MAX_METRO_PEERS} metros. Remove one to add another.` }
  await save(slug, c.ctx.institution.id, c.profile, [...c.current, hit.cbsa])
  captureServerEvent(c.ctx.userId, 'metro_peer_added', { institutionId: c.ctx.institution.id, ownCbsa: c.own.cbsa, peerCbsa: hit.cbsa, size: c.current.length + 1 })
  await recordInstitutionAudit(c.ctx, 'peers.changed', { type: 'metro', id: hit.cbsa, detail: { change: 'added' } })
  return { message: `Added ${hit.name}.` }
}

export async function removeMetroPeer(slug: string, cbsa: string): Promise<Result> {
  const c = await context(slug)
  if ('error' in c) return { error: c.error }
  if (!c.current.includes(cbsa)) return { message: 'That metro is not in your comparison.' }
  const next = c.current.filter((x) => x !== cbsa)
  if (next.length === 0) return { error: 'Keep at least one metro, or use the suggested peers.' }
  await save(slug, c.ctx.institution.id, c.profile, next)
  captureServerEvent(c.ctx.userId, 'metro_peer_removed', { institutionId: c.ctx.institution.id, ownCbsa: c.own.cbsa, peerCbsa: cbsa, size: next.length })
  await recordInstitutionAudit(c.ctx, 'peers.changed', { type: 'metro', id: cbsa, detail: { change: 'removed' } })
  return { message: `Removed ${c.metros.find((m) => m.cbsa === cbsa)?.name ?? 'the metro'}.` }
}

export async function resetMetroPeers(slug: string): Promise<Result> {
  const c = await context(slug)
  if ('error' in c) return { error: c.error }
  await save(slug, c.ctx.institution.id, c.profile, [])
  captureServerEvent(c.ctx.userId, 'metro_peers_reset', { institutionId: c.ctx.institution.id, ownCbsa: c.own.cbsa })
  await recordInstitutionAudit(c.ctx, 'peers.changed', { type: 'metro', detail: { change: 'reset' } })
  return { message: 'Back to the suggested peers.' }
}
