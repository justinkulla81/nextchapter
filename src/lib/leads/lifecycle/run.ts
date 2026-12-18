import 'server-only'
import { prisma } from '@/lib/prisma'
import { publicJobLabels } from '@/lib/jobs/public-job-page-server'
import { LEAD_LIST_KEY, MIN_NUDGE_GAP_MS, NUDGE_DAYS, WELCOME_WINDOW_MS, lifecycleEmailsOn, waitlistVariant, type LeadStep, type LeadVariant } from './config'
import { fileLeadInCrm, isInternalAddress } from './file-lead'
import { companyDisplayNames } from '@/lib/company-tracker/follow-from-email'
import { pickedJourneys } from './journey'
import { lifecycleRef, sendLifecycleEmail } from './send'

const DAY_MS = 24 * 60 * 60 * 1000
const LOOKBACK_MS = 30 * DAY_MS
const MAX_SENDS_PER_RUN = 100

// One variant per address when someone gave us their email in more than one
// place: the strongest signal of intent wins.
const PRIORITY: LeadVariant[] = ['applied_job', 'saved_job', 'job_alert', 'recruiter_interest', 'company_interest', 'waitlist', 'newsletter', 'waitlist_b2b']

interface Lead {
  email: string
  name: string | null
  variant: LeadVariant
  channel: string
  detail: string | null
  capturedAt: Date
  /** When an earlier system already sent the welcome, so the reminders count from then. None do today. */
  welcomeSentAt: Date | null
  /** The journey (persona slug) already on the address's row, e.g. chosen after confirming a job alert. */
  journey?: string | null
  /** The job saved or applied for (a saved or applied job). */
  jobId?: string | null
  /** The saved search (a job alert). */
  search?: { q: string; loc: string; remote: boolean } | null
}

const clean = (email: string) => email.trim().toLowerCase()

async function gatherLeads(now: Date): Promise<{ leads: Lead[]; unsubscribed: Set<string> }> {
  const since = new Date(now.getTime() - LOOKBACK_MS)
  const [saved, alerts, recruiter, companyInterest, newsletter, waitlist, unsubHome, unsubNews] = await Promise.all([
    prisma.homepageLead.findMany({
      where: { kind: 'apply_save', createdAt: { gte: since }, unsubscribedAt: null },
      select: { email: true, searchQ: true, followup: true, createdAt: true, journeySlug: true },
    }),
    // An alert counts from the click that confirmed it: before that they have not said yes.
    prisma.homepageLead.findMany({
      where: { kind: 'job_alert', confirmedAt: { gte: since }, unsubscribedAt: null },
      select: { email: true, searchQ: true, searchLoc: true, searchRemote: true, confirmedAt: true, journeySlug: true },
    }),
    // "Let recruiters in <space> find me" on a job page (searchQ is the space, lower-cased). A handful a month; narrow rows.
    prisma.homepageLead.findMany({
      where: { kind: 'recruiter_interest', createdAt: { gte: since }, unsubscribedAt: null },
      select: { email: true, searchQ: true, createdAt: true, journeySlug: true },
    }),
    // "I'm interested in <company>" on a company page (searchQ is the name, lower-cased). A handful a month; narrow rows.
    prisma.homepageLead.findMany({
      where: { kind: 'company_interest', createdAt: { gte: since }, unsubscribedAt: null },
      select: { email: true, searchQ: true, createdAt: true, journeySlug: true },
    }),
    prisma.newsletterSubscriber.findMany({ where: { createdAt: { gte: since }, unsubscribedAt: null }, select: { email: true, createdAt: true } }),
    prisma.waitlistSignup.findMany({ where: { createdAt: { gte: since } }, select: { audience: true, payload: true, createdAt: true } }),
    prisma.homepageLead.findMany({ where: { unsubscribedAt: { not: null } }, select: { email: true } }),
    prisma.newsletterSubscriber.findMany({ where: { unsubscribedAt: { not: null } }, select: { email: true } }),
  ])

  // One read of the saved jobs' labels, without their posting text (it used to be one full-text read per job, every 5 minutes).
  const jobLabel = await publicJobLabels(saved.map((s) => s.searchQ).filter((q): q is string => !!q)).catch(() => new Map<string, string>())

  const leads: Lead[] = []
  for (const s of saved) {
    // Went on to the employer (Apply click, or the prompt before it) versus only saving the job.
    const applied = s.followup === 'apply_click' || s.followup === 'apply_gate'
    leads.push({ email: clean(s.email), name: null, variant: applied ? 'applied_job' : 'saved_job', channel: applied ? 'Applied job' : 'Saved job', detail: jobLabel.get(s.searchQ) ?? null, capturedAt: s.createdAt, welcomeSentAt: null, journey: s.journeySlug || null, jobId: s.searchQ || null })
  }
  for (const a of alerts) {
    if (!a.confirmedAt) continue
    const detail = [a.searchQ, a.searchLoc && `in ${a.searchLoc}`].filter(Boolean).join(' ') || null
    const search = { q: a.searchQ ?? '', loc: a.searchLoc ?? '', remote: !!a.searchRemote }
    leads.push({ email: clean(a.email), name: null, variant: 'job_alert', channel: 'Job alert', detail, capturedAt: a.confirmedAt, welcomeSentAt: null, journey: a.journeySlug || null, search })
  }
  for (const r of recruiter) {
    leads.push({ email: clean(r.email), name: null, variant: 'recruiter_interest', channel: 'Recruiter interest', detail: r.searchQ || null, capturedAt: r.createdAt, welcomeSentAt: null, journey: r.journeySlug || null })
  }
  // The lead keeps the company name lower-cased: the email uses the Company row's name when there is one (one read, a few rows).
  const companyName = await companyDisplayNames(companyInterest.map((c) => c.searchQ)).catch(() => new Map<string, string>())
  for (const c of companyInterest) {
    const detail = c.searchQ ? (companyName.get(c.searchQ) ?? c.searchQ) : null
    leads.push({ email: clean(c.email), name: null, variant: 'company_interest', channel: 'Company interest', detail, capturedAt: c.createdAt, welcomeSentAt: null, journey: c.journeySlug || null })
  }
  for (const n of newsletter) {
    leads.push({ email: clean(n.email), name: null, variant: 'newsletter', channel: 'Newsletter', detail: null, capturedAt: n.createdAt, welcomeSentAt: null })
  }
  for (const w of waitlist) {
    const variant = waitlistVariant(w.audience)
    const payload = w.payload as Record<string, unknown> | null
    if (!variant || typeof payload?.email !== 'string') continue
    leads.push({
      email: clean(payload.email),
      name: typeof payload.name === 'string' ? payload.name : null,
      variant,
      channel: 'Waitlist',
      detail: w.audience,
      capturedAt: w.createdAt,
      welcomeSentAt: null,
    })
  }

  const unsubscribed = new Set([...unsubHome, ...unsubNews].map((r) => clean(r.email)))
  return { leads, unsubscribed }
}


/**
 * Every address the lifecycle emails cover right now (a saved or applied job, a confirmed job alert, a recruiter- or company-interest ask,
 * the newsletter, a waitlist signup, from the last 30 days). The nurture sequence (src/lib/leads/nurture) leaves these addresses to the lifecycle emails,
 * so nobody gets both.
 */
export async function lifecycleAddresses(now = new Date()): Promise<Set<string>> {
  const { leads } = await gatherLeads(now)
  return new Set(leads.map((l) => clean(l.email)))
}

export interface StepState {
  now: Date
  variant: LeadVariant
  capturedAt: Date
  /** When the welcome went out (by us, or by the older saved-job email). Null = not yet. */
  welcomeAt: Date | null
  nudge1At: Date | null
  nudge2At: Date | null
}

/** The one email due to this address right now, or null. */
export function nextLifecycleStep(s: StepState): LeadStep | null {
  const now = s.now.getTime()
  if (!s.welcomeAt) return now - s.capturedAt.getTime() <= WELCOME_WINDOW_MS ? 'welcome' : null
  const days = NUDGE_DAYS[s.variant]
  const sinceWelcome = now - s.welcomeAt.getTime()
  if (days[0] !== undefined && !s.nudge1At && sinceWelcome >= days[0] * DAY_MS) return 'nudge1'
  if (days[1] !== undefined && s.nudge1At && !s.nudge2At && sinceWelcome >= days[1] * DAY_MS && now - s.nudge1At.getTime() >= MIN_NUDGE_GAP_MS) return 'nudge2'
  return null
}

export interface LifecycleSummary {
  mode: 'on' | 'dry-run'
  addresses: number
  registered: number
  stopped: number
  /** Per step: how many went out (mode on) or would go out (dry run). */
  steps: Record<LeadStep, number>
  failed: number
}

/**
 * The lifecycle pass, run every few minutes by the cron. For each address that
 * gave us an email on the site in the last 30 days: file them in the CRM, skip
 * anyone registered, unsubscribed or on the stop list, then send the next
 * email that is due (welcome within two weeks of signing up, then the reminders
 * on the variant's schedule). Does nothing but file CRM records until
 * LEAD_LIFECYCLE_EMAILS=1; until then it reports what it would send.
 */
export async function runLeadLifecycle(now = new Date()): Promise<LifecycleSummary> {
  const sendOn = lifecycleEmailsOn()
  const summary: LifecycleSummary = { mode: sendOn ? 'on' : 'dry-run', addresses: 0, registered: 0, stopped: 0, steps: { welcome: 0, nudge1: 0, nudge2: 0 }, failed: 0 }

  const { leads, unsubscribed } = await gatherLeads(now)
  const byEmail = new Map<string, Lead>()
  for (const l of leads) {
    if (isInternalAddress(l.email)) continue
    const held = byEmail.get(l.email)
    if (!held || PRIORITY.indexOf(l.variant) < PRIORITY.indexOf(held.variant)) byEmail.set(l.email, l)
  }
  const emails = [...byEmail.keys()]
  summary.addresses = emails.length
  if (emails.length === 0) return summary

  const stepRefs = emails.flatMap((e) => (['welcome', 'nudge1', 'nudge2'] as const).map((s) => lifecycleRef(s, e)))
  const [persons, suppressed, members, sentRows, profiles] = await Promise.all([
    prisma.crmPerson.findMany({ where: { deletedAt: null, email: { in: emails } }, select: { id: true, email: true, candidateId: true } }),
    prisma.mailingSuppression.findMany({ where: { email: { in: emails } }, select: { email: true } }),
    prisma.mailingListMember.findMany({ where: { email: { in: emails }, list: { key: LEAD_LIST_KEY } }, select: { email: true, status: true } }),
    prisma.crmActivity.findMany({ where: { type: 'EMAIL', sourceRef: { in: stepRefs } }, select: { sourceRef: true, occurredAt: true } }),
    // A member whose CRM person is not linked to their profile still counts as registered (one narrow column, matching rows only).
    prisma.candidateProfile.findMany({ where: { email: { in: emails }, registrationCompletedAt: { not: null } }, select: { email: true } }),
  ])
  const picked = await pickedJourneys(emails)
  const registeredEmails = new Set([...persons.filter((p) => p.candidateId).map((p) => p.email!), ...profiles.map((p) => clean(p.email ?? ''))])
  const stopList = new Set(suppressed.map((s) => s.email))
  const offList = new Set(members.filter((m) => m.status !== 'ACTIVE').map((m) => m.email))
  const sentAt = new Map(sentRows.map((r) => [r.sourceRef!, r.occurredAt]))
  const personByEmail = new Map(persons.map((p) => [p.email!, p.id]))
  const onLeadList = new Set(members.map((m) => m.email))

  let sends = 0
  for (const [email, lead] of byEmail) {
    const b2b = lead.variant === 'waitlist_b2b'
    // Filed already (in the CRM and, for a candidate lead, on the leads list): skip the filing. Every run (every 5 minutes) re-filed
    // all ~1,800 leads of the last 30 days, ~150k list reads and as many person lookups in 7 hours (egress alert, 2026-11-21).
    const filedId = personByEmail.get(email)
    const personId =
      filedId && (b2b || onLeadList.has(email))
        ? filedId
        : await fileLeadInCrm({ email, name: lead.name, channel: lead.channel, detail: lead.detail ?? undefined, b2b, capturedAt: lead.capturedAt })

    if (registeredEmails.has(email)) {
      summary.registered++
      continue
    }
    if (unsubscribed.has(email) || stopList.has(email) || offList.has(email)) {
      summary.stopped++
      continue
    }

    // Someone who stopped at the no-Gmail step may still be mid-signup: wait a day before the first email.
    if (lead.detail === 'onboarding_no_gmail' && now.getTime() - lead.capturedAt.getTime() < DAY_MS) continue

    const at = (s: LeadStep) => sentAt.get(lifecycleRef(s, email)) ?? null
    const step = nextLifecycleStep({
      now,
      variant: lead.variant,
      capturedAt: lead.capturedAt,
      welcomeAt: at('welcome') ?? lead.welcomeSentAt,
      nudge1At: at('nudge1'),
      nudge2At: at('nudge2'),
    })
    if (!step) continue

    if (!sendOn) {
      summary.steps[step]++
      continue
    }
    if (sends >= MAX_SENDS_PER_RUN || !personId) continue
    sends++
    const ok = await sendLifecycleEmail({
      email,
      variant: lead.variant,
      step,
      context: { firstName: lead.name?.split(' ')[0] ?? null, detail: lead.detail, journey: picked.get(email) ?? lead.journey ?? null },
      jobId: lead.jobId ?? null,
      search: lead.search ?? null,
      personId,
    })
    if (ok) summary.steps[step]++
    else summary.failed++
  }
  return summary
}
