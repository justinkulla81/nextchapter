'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { CAMPAIGN_LINK_LIMIT, cleanTarget, linkKey, readCampaignLinks } from '@/lib/workforce/edo-reports'
import { isFamily, isLanding, landingTarget, parseEvent } from '@/lib/campaigns/campaign-links'
import { comparePath, metroSlug } from '@/lib/places/compare-cities'
import { homeMetro } from '@/lib/places/home-metro'
import { loadMetros } from '@/lib/workforce/metro-compare-data'

// Workforce Hub › Reports › Campaign report: the organization's campaign links and the spend it enters for each month.
// Both live in Institution.enabledFeatures (campaignLinks, campaignSpend), so no new table. Admins only, never a read-only seat.

export type ReportResult = { ok?: boolean; message?: string; error?: string } | undefined

const text = (f: FormData, k: string) => {
  const v = f.get(k)
  return typeof v === 'string' ? v.trim() : ''
}

async function features(id: string): Promise<Record<string, unknown>> {
  const row = await prisma.institution.findUnique({ where: { id }, select: { enabledFeatures: true } })
  const f = row?.enabledFeatures
  return f && typeof f === 'object' && !Array.isArray(f) ? { ...(f as Record<string, unknown>) } : {}
}

const save = (id: string, f: Record<string, unknown>) => prisma.institution.update({ where: { id }, data: { enabledFeatures: f as Prisma.InputJsonValue } })

export async function addCampaignLink(slug: string, _prev: ReportResult, f: FormData): Promise<ReportResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const label = text(f, 'label').slice(0, 80)
  if (!label) return { error: 'Name the link, for example “Dallas LinkedIn ad”.' }
  const market = text(f, 'market')
  if (market && !/^\d{5}$/.test(market)) return { error: 'Pick a market from the list, or leave it as any market.' }
  // Where it lands (src/lib/campaigns/campaign-links.ts): the region's jobs, the "<home> vs <market>" page, an event page, or a page typed in.
  // A form without the choice (older pages) keeps the old rule: the typed page, else the portal.
  const landsRaw = text(f, 'lands')
  const lands = isLanding(landsRaw) ? landsRaw : 'page'
  const family = text(f, 'family')
  const rawTarget = lands === 'page' ? text(f, 'target') : ''
  const custom = rawTarget ? cleanTarget(rawTarget) : null
  if (rawTarget && !custom) return { error: 'The destination must be a page on launchyournextchapter.com, starting with “/” or “https://launchyournextchapter.com/”.' }
  let event: { date: string; place: string } | undefined
  if (lands === 'event') {
    const e = parseEvent(text(f, 'eventDate'), text(f, 'eventPlace'))
    if ('error' in e) return { error: e.error }
    event = e.event
  }
  const all = await features(ctx.institution.id)
  const links = readCampaignLinks(all)
  if (links.length >= CAMPAIGN_LINK_LIMIT) return { error: `An organization holds up to ${CAMPAIGN_LINK_LIMIT} campaign links. Remove one first.` }
  const base = linkKey(label) || 'link'
  let key = base
  for (let i = 2; links.some((l) => l.key === key); i++) key = `${base.slice(0, 36)}-${i}`
  const [home, metros] = lands === 'jobs' || lands === 'compare' ? await Promise.all([homeMetro(all), loadMetros()]) : [null, []]
  const m = market ? metros.find((x) => x.cbsa === market) : null
  const landed = landingTarget({ lands, slug, key, home, market: market || null, marketSlug: m ? metroSlug(m.name) : null, custom, comparePath })
  if ('error' in landed) return { error: landed.error }
  const target = landed.target
  all.campaignLinks = [...links, { key, label, market: market || null, target, ...(isFamily(family) ? { family } : {}), ...(event ? { event } : {}) }]
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'campaign_link_added', { institutionId: ctx.institution.id, campaignLink: key, market: market || null, hasTarget: !!target, lands, family: isFamily(family) ? family : null, isEvent: !!event })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Added. It is in the list above: share https://launchyournextchapter.com/i/${slug}/c/${key}${event ? ' or print its QR code' : ''}, then click it to test it.` }
}

export async function removeCampaignLink(slug: string, key: string, _prev: ReportResult, _f: FormData): Promise<ReportResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const all = await features(ctx.institution.id)
  const links = readCampaignLinks(all)
  if (!links.some((l) => l.key === key)) return { error: 'That link was not found.' }
  all.campaignLinks = links.filter((l) => l.key !== key)
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'campaign_link_removed', { institutionId: ctx.institution.id, campaignLink: key })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Removed. Visits already counted stay in past reports.' }
}

export async function saveCampaignSpend(slug: string, month: string, _prev: ReportResult, f: FormData): Promise<ReportResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: 'That month is not valid.' }
  const all = await features(ctx.institution.id)
  const links = readCampaignLinks(all)
  const spend: Record<string, number> = {}
  for (const l of links) {
    const raw = text(f, `spend_${l.key}`).replace(/[$,\s]/g, '')
    if (!raw) continue
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { error: `Spend for “${l.label}” must be a dollar amount, like 1500.` }
    spend[l.key] = Math.round(n * 100) / 100
  }
  const byMonth = (all.campaignSpend && typeof all.campaignSpend === 'object' ? { ...(all.campaignSpend as Record<string, unknown>) } : {}) as Record<string, unknown>
  byMonth[month] = spend
  all.campaignSpend = byMonth
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'campaign_spend_saved', { institutionId: ctx.institution.id, month, links: Object.keys(spend).length, totalUsd: Object.values(spend).reduce((a, b) => a + b, 0) })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: 'Spend saved.' }
}
