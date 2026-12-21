'use server'

import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { CAMPAIGN_LINK_LIMIT, linkKey, readCampaignLinks } from '@/lib/workforce/edo-reports'
import { campaignUrl } from '@/lib/campaigns/campaign-links'
import { MAX_TRACKED_INDUSTRIES, landingPath, landingSlug, readTodosDone, readTrackedIndustries, sectorLabel } from '@/lib/workforce/industries'
import { isSectorCode } from '@/lib/warn/industry-sector'

// Talent Hub › Market › Industry layoffs (src/components/higher-ed/screens-hub-industries.tsx) and the setup sequence's Industries
// step. Everything lives in Institution.enabledFeatures (trackedIndustries, industryLayoffMin, industryTodosDone, campaignLinks):
// no new table. Admins and staff who can write; never a read-only seat.

export type IndustryResult = { ok?: boolean; error?: string; message?: string; url?: string } | undefined

async function features(id: string): Promise<Record<string, unknown>> {
  const row = await prisma.institution.findUnique({ where: { id }, select: { enabledFeatures: true } })
  const f = row?.enabledFeatures
  return f && typeof f === 'object' && !Array.isArray(f) ? { ...(f as Record<string, unknown>) } : {}
}
const save = (id: string, f: Record<string, unknown>) => prisma.institution.update({ where: { id }, data: { enabledFeatures: f as Prisma.InputJsonValue } })

/** The industries to track (up to six NAICS sectors) and the layoff size that makes a to-do. */
export async function saveTrackedIndustries(slug: string, codes: string[], layoffMin: number): Promise<IndustryResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const clean = [...new Set(codes.filter(isSectorCode))]
  if (!clean.length) return { error: 'Pick at least one industry.' }
  if (clean.length > MAX_TRACKED_INDUSTRIES) return { error: `You can track up to ${MAX_TRACKED_INDUSTRIES} industries. Remove one first.` }
  if (!Number.isInteger(layoffMin) || layoffMin < 1 || layoffMin > 100_000) return { error: 'The layoff size must be a whole number of workers, like 100.' }
  const all = await features(ctx.institution.id)
  const before = readTrackedIndustries(all)
  all.trackedIndustries = clean
  all.industryLayoffMin = layoffMin
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'tracked_industries_saved', { institutionId: ctx.institution.id, industries: clean, count: clean.length, previousCount: before.length, layoffMin })
  if (!before.length) captureServerEvent(ctx.userId, 'setup_step_completed', { institutionId: ctx.institution.id, step: 'industries', count: clean.length })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `Tracking ${clean.length} ${clean.length === 1 ? 'industry' : 'industries'}. New layoffs of ${layoffMin.toLocaleString('en-US')} or more workers become to-dos.` }
}

/** One click: a campaign link to the landing page for an industry and city, so visits and sign-ups are counted for it. */
export async function createIndustryCampaignLink(slug: string, a: { sector: string; city: string; state: string; cbsa: string | null; eventId: string | null }): Promise<IndustryResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  if (!isSectorCode(a.sector)) return { error: 'That industry was not found. Reload the page.' }
  const page = landingSlug(a.sector, a.city, a.state)
  if (!page) return { error: 'This layoff has no city we can place, so it has no landing page. Use the industry’s largest city instead.' }
  const target = landingPath(slug, page)
  const all = await features(ctx.institution.id)
  const links = readCampaignLinks(all)
  const existing = links.find((l) => l.target === target)
  if (existing) return { ok: true, url: campaignUrl(slug, existing.key), message: 'This link already exists. Share it as it is.' }
  if (links.length >= CAMPAIGN_LINK_LIMIT) return { error: `An organization holds up to ${CAMPAIGN_LINK_LIMIT} campaign links. Remove one in Reports › Campaign report first.` }
  const label = `${sectorLabel(a.sector)} layoffs, ${a.city}`.slice(0, 80)
  const base = linkKey(label) || 'industry-link'
  let key = base
  for (let i = 2; links.some((l) => l.key === key); i++) key = `${base.slice(0, 36)}-${i}`
  const market = a.cbsa && /^\d{5}$/.test(a.cbsa) ? a.cbsa : null
  all.campaignLinks = [...links, { key, label, market, target }]
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'industry_kit_link_created', { institutionId: ctx.institution.id, campaignLink: key, industry: a.sector, city: a.city, state: a.state, market, eventId: a.eventId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, url: campaignUrl(slug, key), message: 'Link created. It is also in Reports › Campaign report, where its visits and sign-ups are counted.' }
}

/** A to-do handled: it leaves the list. */
export async function markIndustryTodoDone(slug: string, eventId: string): Promise<IndustryResult> {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  if (!/^[a-z0-9]{8,40}$/i.test(eventId)) return { error: 'That layoff was not found. Reload the page.' }
  const all = await features(ctx.institution.id)
  const done = readTodosDone(all)
  if (!done.includes(eventId)) all.industryTodosDone = [...done, eventId].slice(-200)
  await save(ctx.institution.id, all)
  captureServerEvent(ctx.userId, 'industry_todo_done', { institutionId: ctx.institution.id, eventId })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true }
}
