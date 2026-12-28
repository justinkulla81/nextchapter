'use server'

import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { getClientIp } from '@/lib/http/client-ip'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { jobAlertEmailsOn } from '@/lib/leads/job-alert-config'
import { sendAlertConfirmation } from '@/lib/leads/job-alerts'
import { notifyNewLead } from '@/lib/leads/notify-new-lead'
import { isMemberEmail } from '@/lib/leads/member-job-link'
import { saveAppliedJob } from '@/lib/leads/apply-save'
import { normalizeState } from '@/lib/workforce/grant-leads'
import { REGION_ALERT_KIND, cleanKeyword } from './board-owner'
import { isBoardRole, type BoardRole } from './board-roles'
import { regionBySlug } from './regions'
import { EMPTY_FILTER, parseBoardFilter, savedSearchLabel, savedSearchQuery } from './region-board'
import { REF_COOKIE, refFromCookie } from './referral-share'
import { referralTag } from './referral'

// The region board's one sign-up (2026-12-24), in place of the separate job alert, "Save this job" and profile asks on the board,
// its alerts page and a job reached from the board: email, the state they live in, the role they want (the board's role picks or
// "Other", with an optional title) and "<org> may follow up with me" (off unless ticked).
//
// One record: a HomepageLead of kind region_job_alert, the same row the weekly region job email and the light-account follow-ups
// already read (searchLoc: the region, searchQ: the saved search, with the role in it, situation: its industry, homeState, followUpOrg
// and followUpAt for the organization). It is the person's starter profile with the organization: the state grant report reads it as a
// lead (src/lib/workforce/grant-leads.ts) when the answers qualify. No account is opened here; the résumé step that follows is the
// existing hireability flow. On a job page the job is saved too, by the "Save this job" path (src/lib/leads/apply-save.ts).
//
// An address already on file: the same search is kept (blanks filled in, nothing overwritten) and a member account is told so plainly.
// A friend who came through a share link: the sharer's referral tag (cookie nc_region_ref, ./referral-share.ts) goes on a new row only.

export type RegionSignupState =
  | {
      error?: string
      saved?: boolean
      email?: string
      homeState?: string
      role?: string
      title?: string
      followUp?: boolean
      confirmEmailed?: boolean
      /** The address already has a NextChapter account: the jobs were added to it. */
      existingAccount?: boolean
      /** The address was already signed up for this search. */
      returning?: boolean
      institutionId?: string | null
      /** The person's own referral tag, for the share links on this browser. */
      refTag?: string | null
      jobSaved?: boolean
    }
  | undefined

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (f: FormData, k: string, max: number) => ((f.get(k) as string | null) ?? '').trim().slice(0, max)

export async function saveRegionSignup(regionSlug: string, _prev: RegionSignupState, f: FormData): Promise<RegionSignupState> {
  if (text(f, 'website', 200)) return { saved: true }
  const region = regionBySlug(regionSlug)
  const email = text(f, 'email', 200).toLowerCase()
  const homeState = normalizeState(text(f, 'homeState', 40)) ?? ''
  const roleRaw = text(f, 'role', 40)
  const role: BoardRole | 'other' | '' = roleRaw === 'other' ? 'other' : isBoardRole(roleRaw) && region?.rolePicks?.includes(roleRaw) ? roleRaw : ''
  const title = role === 'other' || !region?.rolePicks?.length ? cleanKeyword(text(f, 'title', 200)) : ''
  const followUp = f.get('followUp') === 'yes'
  const jobId = text(f, 'jobId', 60)
  const kept = { email, homeState, role, title, followUp }
  if (!region) return { error: 'This job board is not available.', ...kept }
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address, like name@example.com.', ...kept }
  if (!(await allowByIp('region-alert', 10, HOUR_MS)) || !(await allowByTarget('region-alert', email, 5, DAY_MS))) {
    return { error: 'Too many sign-ups from this network. Try again in an hour.', ...kept }
  }

  // The alert: the board's filters as they were, with the role picked (a role pick replaces the board's; "Other" adds its title as
  // the keyword when the search had none).
  const base = text(f, 'search', 600)
  const filter = { ...(base ? parseBoardFilter(region, Object.fromEntries(new URLSearchParams(base))) : EMPTY_FILTER) }
  if (role && role !== 'other') filter.role = role
  if (title && !filter.q) filter.q = title
  const search = savedSearchQuery(filter)
  const industry = filter.industry ?? ''

  try {
    const ip = await getClientIp()
    const jar = await cookies()
    const ownTag = referralTag(email)
    const refTag = refFromCookie(jar.get(REF_COOKIE)?.value, region.slug)
    const referredBy = refTag && refTag !== ownTag ? refTag : null
    const key = { email, kind: REGION_ALERT_KIND, situation: industry, searchQ: search, searchLoc: region.slug, searchRemote: false }
    const select = { id: true, unsubscribeToken: true, confirmedAt: true, confirmSentAt: true, homeState: true, followUpOrg: true } as const
    const [existing, org, existingAccount] = await Promise.all([
      prisma.homepageLead.findUnique({ where: { email_kind_situation_searchQ_searchLoc_searchRemote: key }, select }),
      region.ownerSlug ? prisma.institution.findUnique({ where: { slug: region.ownerSlug }, select: { id: true } }).catch(() => null) : Promise.resolve(null),
      isMemberEmail(email),
    ])
    const consentOrg = followUp ? org : null
    // An existing row keeps what it has: only blanks are filled in, and a new tick of the follow-up box is recorded.
    const lead = existing
      ? await prisma.homepageLead.update({
          where: { id: existing.id },
          data: { unsubscribedAt: null, ...(homeState && !existing.homeState ? { homeState } : {}), ...(consentOrg && !existing.followUpOrg ? { followUpOrg: consentOrg.id, followUpAt: new Date() } : {}) },
          select,
        })
      : await prisma.homepageLead.create({
          data: { ...key, source: `region:${region.slug}`, ip, ...(homeState ? { homeState } : {}), ...(consentOrg ? { followUpOrg: consentOrg.id, followUpAt: new Date() } : {}), ...(referredBy ? { referredBy } : {}) },
          select,
        })
    const label = savedSearchLabel(filter, region)
    if (!existing) notifyNewLead({ email, channel: 'Region sign-up', detail: `${region.name} · ${label}` })
    if (consentOrg) captureServerEvent(email, 'follow_up_consent_set', { institutionId: consentOrg.id, on: true, source: 'region_signup', region: region.slug, homeState: homeState || null })
    if (refTag) captureServerEvent(email, 'referral_signup', { region: region.slug, institutionId: org?.id ?? null, referrerKnown: !!referredBy && !existing })

    const needsConfirm = !lead.confirmedAt && (!lead.confirmSentAt || lead.confirmSentAt.getTime() < Date.now() - DAY_MS)
    const confirmEmailed = needsConfirm
      ? await sendAlertConfirmation({ id: lead.id, email, unsubscribeToken: lead.unsubscribeToken }, {
          what: `a weekly email of new ${label === 'All new jobs' ? 'jobs' : `jobs for ${label}`} in ${region.name}`,
          subject: `Confirm your weekly ${region.name} job email`,
          enabled: jobAlertEmailsOn(),
          leadKind: REGION_ALERT_KIND,
        })
      : false
    captureServerEvent(email, 'alert_subscribed', { kind: REGION_ALERT_KIND, region: region.slug, industry: industry || null, role: role || null, savedSearch: !!search, confirmEmailed, returning: !!existing, homeState: homeState || null, followUp: !!consentOrg, unified: true, jobId: jobId || null })

    // From a job page: the job is saved too, by the "Save this job" path (its own email and saved-jobs cookie). Never fails the sign-up.
    let jobSaved = false
    if (jobId) {
      const fd = new FormData()
      fd.set('email', email)
      fd.set('jobId', jobId)
      fd.set('trigger', 'save_link')
      jobSaved = !!(await saveAppliedJob(undefined, fd).catch(() => undefined))?.saved
    }
    return { saved: true, ...kept, followUp: !!consentOrg, confirmEmailed, existingAccount, returning: !!existing, institutionId: org?.id ?? null, refTag: ownTag, jobSaved }
  } catch (e) {
    console.error('region signup failed:', e instanceof Error ? e.message : e)
    return { error: 'Something went wrong on our side. Your answers are still here: try again in a minute.', ...kept }
  }
}
