'use server'

import { cookies, headers } from 'next/headers'
import { LEAD_COOKIE, LEAD_COOKIE_MAX_AGE } from '@/lib/leads/lifecycle/prefill'
import { markerDomain } from '@/lib/auth/member-marker'
import { makeUnsubscribeToken } from '@/lib/mailing/unsubscribe-token'
import { posthogCookieName, posthogDistinctId } from '@/lib/posthog/visitor-id'
import { prisma } from '@/lib/prisma'
import { getClientIp } from '@/lib/http/client-ip'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { createResend, isUndeliverableAddress } from '@/lib/email/resend-client'
import { PERSONAS } from '@/lib/constants/personas'
import { planFor } from '@/lib/leads/first-week-plans'
import { unemploymentStep } from '@/lib/marketing/unemployment-start'
import { AFTER_LAYOFF_UNTAGGED, afterLayoffSourceFromUrl } from '@/lib/marketing/after-layoff-source'
import { afterLayoffFrom } from '@/lib/layoffs/let-go-types'
import { ALL_STATE_CODES } from '@/lib/seo/states'
import { cleanPublicQuery } from '@/lib/jobs/public-board'
import JourneyPlanEmail from '@/emails/journey-plan'
import { sendJobAlertConfirmation } from '@/lib/leads/job-alerts'
import { notifyNewLead } from '@/lib/leads/notify-new-lead'
import { schoolPagePath } from '@/lib/layoffs/school-page'
import { leadLinker } from '@/lib/email/lead-click-link'

// Homepage lead capture, no account needed. Two forms:
//  - the journey picker: where you are in your search, and a one-time first-week plan email
//    (the whole cost is one email per new address, at most one a week; no AI)
//  - a saved job search on /jobs: stored, then (when JOB_ALERT_EMAILS=1) one confirmation email;
//    alerts start only after the confirm click (see lib/leads/job-alerts.ts).

export type JourneyState = { error?: string; done?: boolean; email?: string; slug?: string; capped?: boolean } | undefined
export type SavedSearchState = { error?: string; saved?: boolean; email?: string; confirmEmailed?: boolean } | undefined

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const FOLLOWUPS = new Set(['just_starting', 'weeks', 'months', 'long'])
// The company page's journey form (src/components/layoffs/landing) sends its answers with the email. Only these values are kept.
const PAGE_VARIANTS = new Set(['layoff', 'buyout', 'neither'])
const NEXT_STEPS = new Set(['field', 'pivot', 'school', 'move'])
const HELP_PICKS = ['market', 'ai', 'network', 'coach']
const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || 'https://launchyournextchapter.com'
const GENERIC_ERROR = 'Something went wrong. Try again in a minute.'

// The Resend plan shares one daily limit (100 on the free tier) with every email the product
// sends: digests, briefings, candidate mail. Plan emails get a slice of it, so a busy day of
// signups can never crowd out the rest. Over the cap the lead is still saved (planSentAt stays
// null) and the person is told, so no one is promised an email that will not come.
const PLAN_DAILY_CAP = () => {
  const n = Number(process.env.JOURNEY_PLAN_DAILY_CAP)
  return Number.isFinite(n) && n >= 0 ? n : 25
}

const text = (formData: FormData, k: string, max: number) => ((formData.get(k) as string | null) ?? '').trim().slice(0, max)

/**
 * Someone gave their email on /after-a-layoff: sets the signed cookie that prefills it at registration, and returns the id their events go
 * under. The submit is recorded on the server, where the lead is saved, so a browser that has not loaded PostHog yet does not lose it; the
 * visitor's PostHog id, when their cookie has one, joins it to their after_a_layoff_viewed.
 */
async function rememberAfterLayoffLead(email: string): Promise<string> {
  const jar = await cookies()
  // The value is the signed token the email links use (the details step verifies it and reads the address from it), not the lead's row token.
  // A missing signing secret must never stop the lead from being saved, so a failure here only skips the prefill.
  try {
    jar.set(LEAD_COOKIE, makeUnsubscribeToken(email, null), { domain: markerDomain(process.env.NEXT_PUBLIC_APP_URL), httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: LEAD_COOKIE_MAX_AGE })
  } catch (error) {
    console.error('lead cookie failed:', error instanceof Error ? error.message : error)
  }
  return posthogDistinctId(jar.get(posthogCookieName())?.value) ?? email
}

export async function submitJourneyLead(_prev: JourneyState, formData: FormData): Promise<JourneyState> {
  // A field real people never see: filled in means a bot. Answer as success, store nothing.
  if (text(formData, 'website', 200)) return { done: true }

  const email = text(formData, 'email', 200).toLowerCase()
  const persona = PERSONAS.find((p) => p.slug === text(formData, 'situation', 60))
  const followupRaw = text(formData, 'followup', 20)
  const followup = FOLLOWUPS.has(followupRaw) ? followupRaw : ''
  // Which page the form was on. Only the homepage, a /network page, an employer's layoff guide or the save step on /jobs may be named; anything else is 'home'.
  const sourceSent = text(formData, 'source', 100)
  // Submitted before the page's scripts loaded: the link's tag is still on the address the form was posted from.
  const sourceRaw = sourceSent === AFTER_LAYOFF_UNTAGGED ? afterLayoffSourceFromUrl((await headers()).get('referer')) : sourceSent
  const source = /^(after-a-layoff(:[a-z0-9_-]{1,60})?|network:[a-z0-9:-]{1,90}|layoffs:guide:[a-z0-9-]{1,80}|employer:[a-z0-9-]{1,80}|jobs:(job|search)|page:(state|county|city|industry|function|title|company|college|ranking|topic):[a-z0-9-]{1,70})$/.test(sourceRaw) ? sourceRaw : 'home'
  const variantRaw = text(formData, 'variant', 20)
  const answers = {
    pageVariant: PAGE_VARIANTS.has(variantRaw) ? variantRaw : '',
    answerKey: /^[a-z-]{1,30}$/.test(text(formData, 'answerKey', 30)) ? text(formData, 'answerKey', 30) : '',
    nextStep: NEXT_STEPS.has(text(formData, 'next', 20)) ? text(formData, 'next', 20) : '',
    helpPicked: text(formData, 'help', 60).split(',').filter((h) => HELP_PICKS.includes(h)).join(','),
    schoolUnitid: /^\d{4,8}$/.test(text(formData, 'schoolUnitid', 8)) ? text(formData, 'schoolUnitid', 8) : '',
    schoolName: '',
    joinCommunity: false,
    // The state they worked in, from the unemployment question on /after-a-layoff.
    homeState: ALL_STATE_CODES.includes(text(formData, 'homeState', 2)) ? text(formData, 'homeState', 2) : '',
  }
  if (answers.schoolUnitid) {
    answers.schoolName = text(formData, 'schoolName', 120)
    answers.joinCommunity = text(formData, 'joinCommunity', 2) === '1'
  }
  if (!persona) return { error: 'Pick the one that sounds most like you.', email }
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address.', email }

  if (!(await allowByIp('journey-lead', 8, HOUR_MS)) || !(await allowByTarget('journey-lead', email, 3, DAY_MS))) {
    return { error: 'Too many requests from this network. Try again later.', email }
  }

  try {
    const ip = await getClientIp()
    const key = { email, kind: 'journey', situation: persona.slug, searchQ: '', searchLoc: '', searchRemote: false }
    const existing = await prisma.homepageLead.findUnique({
      where: { email_kind_situation_searchQ_searchLoc_searchRemote: key },
      select: { id: true, unsubscribeToken: true, planSentAt: true, unsubscribedAt: true },
    })
    const lead = existing
      ? await prisma.homepageLead.update({
          where: { id: existing.id },
          data: { followup, unsubscribedAt: null, ...Object.fromEntries(Object.entries(answers).filter(([, v]) => v !== '' && v !== false)) },
          select: { id: true, unsubscribeToken: true, planSentAt: true },
        })
      : await prisma.homepageLead.create({
          data: { ...key, source, followup, ip, ...answers },
          select: { id: true, unsubscribeToken: true, planSentAt: true },
        })
    if (!existing) notifyNewLead({ email, channel: 'Journey picker', detail: source })

    // One plan email per address per week, whichever situation they picked, and never to a
    // plan already sent for this one. Sending is best effort: a failure keeps the lead.
    let emailed = false
    const weekAgo = new Date(Date.now() - 7 * DAY_MS)
    const recentlySent = await prisma.homepageLead.count({
      where: { email, kind: 'journey', planSentAt: { gte: weekAgo } },
    })
    let capped = false
    if (!lead.planSentAt && recentlySent === 0 && process.env.RESEND_API_KEY && !isUndeliverableAddress(email)) {
      const startOfDay = new Date()
      startOfDay.setUTCHours(0, 0, 0, 0)
      const sentToday = await prisma.homepageLead.count({ where: { kind: 'journey', planSentAt: { gte: startOfDay } } })
      capped = sentToday >= PLAN_DAILY_CAP()
    }
    if (!capped && !lead.planSentAt && recentlySent === 0 && process.env.RESEND_API_KEY && !isUndeliverableAddress(email)) {
      try {
        const plan = planFor(persona.slug)
        // Someone who answered the unemployment question gets that step written for their answer and state, in place of "File now".
        const filing = persona.slug === 'laid-off' ? unemploymentStep(answers.answerKey, answers.homeState) : null
        const unsubscribeUrl = `${APP_URL()}/api/unsubscribe/lead/${lead.unsubscribeToken}`
        // The button and the school link go through the signed click redirect (email_link_clicked); unsubscribe is never wrapped.
        const link = leadLinker(APP_URL(), email, 'journey_plan', 'journey')
        const schoolPath = answers.joinCommunity && answers.schoolName ? await schoolPagePath(answers.schoolUnitid) : null
        const { error } = await createResend(process.env.RESEND_API_KEY, 'candidate').emails.send({
          from: 'NextChapter <support@launchyournextchapter.com>',
          replyTo: 'support@launchyournextchapter.com',
          to: email,
          subject: `Your first week: ${persona.label}`,
          react: JourneyPlanEmail({
            situationLabel: persona.label,
            intro: plan.intro,
            steps: filing ? [filing, ...plan.steps.slice(1)] : plan.steps,
            startUrl: link(`${APP_URL()}/start/${persona.slug}`, 'cta'),
            unsubscribeUrl,
            school: answers.joinCommunity && answers.schoolName ? { name: answers.schoolName, url: schoolPath ? link(`${APP_URL()}${schoolPath}`, 'school') : null } : undefined,
          }),
          headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` },
        })
        if (error) {
          console.error('journey plan email failed:', error)
        } else {
          await prisma.homepageLead.update({ where: { id: lead.id }, data: { planSentAt: new Date() } })
          emailed = true
          captureServerEvent(email, 'email_sent', { email_kind: 'journey_plan', situation: persona.slug, school_shown: !!schoolPath })
        }
      } catch (e) {
        console.error('journey plan email failed:', e)
      }
    }

    // Someone who asks /after-a-layoff for their plan by email may start registration later: the signed cookie prefills their email on the details step. Registration runs on candidate.<site>, so the cookie is set on the whole site's domain (a host-only cookie never reaches it).
    if (source.startsWith('after-a-layoff')) {
      const visitor = await rememberAfterLayoffLead(email)
      const landing = { form: 'plan', source, utmSource: source.split(':')[1] ?? null, situation: persona.slug, emailed, capped, returning: !!existing }
      captureServerEvent(visitor, 'after_a_layoff_submitted', landing)
    }
    captureServerEvent(email, 'journey_lead_submitted', { situation: persona.slug, followup, source, emailed, capped, returning: !!existing, ...answers, helpCount: answers.helpPicked ? answers.helpPicked.split(',').length : 0 })
    return { done: true, email, slug: persona.slug, capped }
  } catch (error) {
    console.error('journey lead failed:', error instanceof Error ? error.message : error)
    return { error: GENERIC_ERROR, email }
  }
}

export async function saveJobSearchAlert(_prev: SavedSearchState, formData: FormData): Promise<SavedSearchState> {
  if (text(formData, 'website', 200)) return { saved: true }

  const email = text(formData, 'email', 200).toLowerCase()
  if (!EMAIL.test(email)) return { error: 'Enter a valid email address.', email }
  const query = cleanPublicQuery({ q: text(formData, 'q', 100), loc: text(formData, 'loc', 100), remote: text(formData, 'remote', 5) })
  // Which page's box: the search results ('jobs'), /after-a-layoff, or an employer, job-title, salary or place page. Anything else is 'jobs'.
  const alertSource = afterLayoffFrom(text(formData, 'source', 80)) ? text(formData, 'source', 80) : /^page:(employer|title|salary|place|industry|function|college|company|ranking)$/.test(text(formData, 'source', 30)) ? text(formData, 'source', 30) : 'jobs'
  // They told us they were laid off, so the lead starts on that journey instead of a guess from the search words.
  const afterLayoff = alertSource.startsWith('after-a-layoff')

  if (!(await allowByIp('job-alert', 10, HOUR_MS)) || !(await allowByTarget('job-alert', email, 5, DAY_MS))) {
    return { error: 'Too many requests from this network. Try again later.', email }
  }

  try {
    const ip = await getClientIp()
    const key = { email, kind: 'job_alert', situation: '', searchQ: query.q.toLowerCase(), searchLoc: query.loc.toLowerCase(), searchRemote: query.remote }
    const existing = await prisma.homepageLead.findUnique({
      where: { email_kind_situation_searchQ_searchLoc_searchRemote: key },
      select: { id: true, unsubscribeToken: true, confirmedAt: true, confirmSentAt: true },
    })
    const lead = existing
      ? await prisma.homepageLead.update({ where: { id: existing.id }, data: { unsubscribedAt: null }, select: { id: true, unsubscribeToken: true, confirmedAt: true, confirmSentAt: true } })
      : await prisma.homepageLead.create({ data: { ...key, source: alertSource, ip, ...(afterLayoff ? { journeySlug: 'laid-off' } : {}) }, select: { id: true, unsubscribeToken: true, confirmedAt: true, confirmSentAt: true } })
    if (!existing) notifyNewLead({ email, channel: 'Job alert', detail: alertSource })

    // Double opt-in: one confirmation email per saved search (again after a day if it was never clicked).
    // Sends only when JOB_ALERT_EMAILS=1 and under the daily cap.
    const dayAgo = Date.now() - DAY_MS
    const needsConfirm = !lead.confirmedAt && (!lead.confirmSentAt || lead.confirmSentAt.getTime() < dayAgo)
    const confirmEmailed = needsConfirm
      ? await sendJobAlertConfirmation({ id: lead.id, email, unsubscribeToken: lead.unsubscribeToken, searchQ: key.searchQ, searchLoc: key.searchLoc, searchRemote: key.searchRemote })
      : false
    if (afterLayoff) {
      const visitor = await rememberAfterLayoffLead(email)
      captureServerEvent(visitor, 'after_a_layoff_submitted', { form: 'jobs', source: alertSource, utmSource: alertSource.split(':')[1] ?? null, q: query.q, like: text(formData, 'like', 80) || null, emailed: confirmEmailed, returning: !!existing })
    }
    captureServerEvent(email, 'job_alert_signup_submitted', { source: alertSource, q: query.q, loc: query.loc, remote: query.remote, returning: !!existing })
    captureServerEvent(email, 'alert_subscribed', { q: query.q, loc: query.loc, remote: query.remote, confirmEmailed, returning: !!existing })
    return { saved: true, email, confirmEmailed }
  } catch (error) {
    console.error('job alert signup failed:', error instanceof Error ? error.message : error)
    return { error: GENERIC_ERROR, email }
  }
}
