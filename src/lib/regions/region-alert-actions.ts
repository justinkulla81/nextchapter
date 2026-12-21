'use server'

import { prisma } from '@/lib/prisma'
import { getClientIp } from '@/lib/http/client-ip'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { jobAlertEmailsOn } from '@/lib/leads/job-alert-config'
import { sendAlertConfirmation } from '@/lib/leads/job-alerts'
import { notifyNewLead } from '@/lib/leads/notify-new-lead'
import { REGION_ALERT_KIND, alertLabel, cleanKeyword } from './board-owner'
import { regionBySlug } from './regions'
import { parseBoardFilter, savedSearchLabel, savedSearchQuery } from './region-board'

// "Email me new jobs each week" on a region board's alerts page (/jobs/region/<slug>/alerts). Stored as a HomepageLead of kind
// region_job_alert (searchLoc: the region, searchQ: the keyword, situation: the industry), confirmed by email before anything is
// sent; the weekly emails are runRegionAlerts (board-owner-server.ts). "Email me new jobs for this search" on the board sends its
// filters as `search`: then searchQ holds the saved search's query string (region-board.ts savedSearchQuery) and situation its industry.

export type RegionAlertState = { error?: string; saved?: boolean; email?: string; keyword?: string; industry?: string; confirmEmailed?: boolean } | undefined

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (f: FormData, k: string, max: number) => ((f.get(k) as string | null) ?? '').trim().slice(0, max)

export async function saveRegionAlert(regionSlug: string, _prev: RegionAlertState, f: FormData): Promise<RegionAlertState> {
  if (text(f, 'website', 200)) return { saved: true }
  const region = regionBySlug(regionSlug)
  const email = text(f, 'email', 200).toLowerCase()
  const saved = region ? parseBoardFilter(region, Object.fromEntries(new URLSearchParams(text(f, 'search', 600)))) : null
  const search = saved ? savedSearchQuery(saved) : ''
  const keyword = search ? saved!.q : cleanKeyword(text(f, 'keyword', 200))
  const industryRaw = search ? saved!.industry ?? '' : text(f, 'industry', 60)
  const industry = region?.industries.find((i) => i.slug === industryRaw)?.slug ?? ''
  if (!region) return { error: 'This job board is not available.', email, keyword, industry }
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address, like name@example.com.', email, keyword, industry }
  if (!(await allowByIp('region-alert', 10, HOUR_MS)) || !(await allowByTarget('region-alert', email, 5, DAY_MS))) {
    return { error: 'Too many sign-ups from this network. Try again in an hour.', email, keyword, industry }
  }
  try {
    const ip = await getClientIp()
    const key = { email, kind: REGION_ALERT_KIND, situation: industry, searchQ: search || keyword, searchLoc: region.slug, searchRemote: false }
    const existing = await prisma.homepageLead.findUnique({ where: { email_kind_situation_searchQ_searchLoc_searchRemote: key }, select: { id: true } })
    const select = { id: true, unsubscribeToken: true, confirmedAt: true, confirmSentAt: true } as const
    const lead = existing
      ? await prisma.homepageLead.update({ where: { id: existing.id }, data: { unsubscribedAt: null }, select })
      : await prisma.homepageLead.create({ data: { ...key, source: `region:${region.slug}`, ip }, select })
    if (!existing) notifyNewLead({ email, channel: 'Region job alert', detail: `${region.name} · ${search ? savedSearchLabel(saved!, region) : `${keyword}${industry ? ` · ${industry}` : ''}`}` })
    const label = search
      ? `jobs for your search (${savedSearchLabel(saved!, region)})`
      : alertLabel({ keyword, industryLabel: region.industries.find((i) => i.slug === industry)?.label ?? null })
    const needsConfirm = !lead.confirmedAt && (!lead.confirmSentAt || lead.confirmSentAt.getTime() < Date.now() - DAY_MS)
    const confirmEmailed = needsConfirm
      ? await sendAlertConfirmation({ id: lead.id, email, unsubscribeToken: lead.unsubscribeToken }, {
          what: `a weekly email of new ${label} in ${region.name}`,
          subject: `Confirm your weekly ${region.name} job email`,
          enabled: jobAlertEmailsOn(),
          leadKind: REGION_ALERT_KIND,
        })
      : false
    captureServerEvent(email, 'alert_subscribed', { kind: REGION_ALERT_KIND, region: region.slug, industry: industry || null, hasKeyword: !!keyword, savedSearch: !!search, confirmEmailed, returning: !!existing })
    return { saved: true, email, keyword, industry, confirmEmailed }
  } catch (e) {
    console.error('region alert signup failed:', e instanceof Error ? e.message : e)
    return { error: 'Something went wrong on our side. Try again in a minute.', email, keyword, industry }
  }
}
