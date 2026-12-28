import 'server-only'
import { randomUUID } from 'crypto'
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { captureServerEvent } from '@/lib/posthog/server'
import { createClient } from '@/lib/supabase/server'
import { BOARD_VISIT_BOT } from './board-visits'
import { REGION_ALERT_KIND } from './board-owner'
import { regionCountyOf } from './region-board'
import { REGIONS, regionBySlug, type RegionConfig } from './regions'
import { regionForOrg } from './region-org'
import { makeToken, readToken } from './apply-confirm-tokens'
import {
  ASK_WINDOW_DAYS, askAnswerOf, cleanHireMonth, countsAsEmployerView, distinctViewers, isAskAnswer, pickAsks, whoKey,
  type AskAnswer, type AskRow, type HireReportRow,
} from './apply-confirm'

// "Did you apply?" asked in emails people already get, and "Employers viewed your profile", database side (rules: ./apply-confirm.ts).
// Every read and write is fail-soft: until prisma/manual/2026-12-24-confirm-and-views.sql is applied, nothing is recorded or asked.
//
// Data use (narrow keyed reads only; no posting text):
//  - an Apply click by a known person: one posting read by primary key (~150 B, held 10 minutes), one ~200 B upsert (and the My jobs
//    row for a member). Board Apply clicks are ~330 a month, most of them anonymous.
//  - Tuesday member email: one indexed read of the person's open asks (≤20 × ~200 B) and their My jobs rows, and one count of their
//    profile views (≤50 rows × ~40 B). Only members with a board click or a view read more than an empty index probe.
//  - weekly region alert run: the due subscribers' open asks in one read (≤2,000 × ~200 B at the cap; a few rows today).
//  - shared-Dossier page: one insert of ≤500 small rows a viewing employer a day (duplicates skipped).
//  - grant report: the organization's Yes answers and hire answers in the window (≤50,000 × ~60 B), held 10 minutes with the report.
// Well under 0.01 GB a day.

const DAY = 86_400_000
const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || 'https://launchyournextchapter.com'

const quiet = <T,>(label: string, fallback: T) => (e: unknown) => {
  console.warn(`[apply-confirm] ${label} failed (table not applied yet?):`, e instanceof Error ? e.message.slice(0, 160) : e)
  return fallback
}

// ── Who clicked ─────────────────────────────────────────────────────────

export type Clicker = { candidateId: string; leadId?: undefined } | { leadId: string; candidateId?: undefined }

/** The signed-in member behind this request (only when a session cookie is there, so anonymous clicks cost nothing). */
async function signedInCandidate(): Promise<string | null> {
  try {
    const jar = await cookies()
    if (!jar.getAll().some((c) => c.name.startsWith('sb-'))) return null
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    if (!data.user) return null
    const p = await prisma.candidateProfile.findUnique({ where: { userId: data.user.id }, select: { id: true, isSampleData: true } })
    return p && !p.isSampleData ? p.id : null
  } catch {
    return null
  }
}

/** The region job alert subscriber behind a board token from their alert email: confirmed and still subscribed. */
async function subscriberOf(token: string | null | undefined): Promise<string | null> {
  const id = readToken('board-sub', token)
  if (!id) return null
  const lead = await prisma.homepageLead.findUnique({ where: { id }, select: { kind: true, confirmedAt: true, unsubscribedAt: true } }).catch(() => null)
  return lead && lead.kind === REGION_ALERT_KIND && lead.confirmedAt && !lead.unsubscribedAt ? id : null
}

/** A signed-in member first, else a subscriber's token. Null: an anonymous click (or a crawler), which is not recorded here. */
export async function knownClicker(subToken: string | null | undefined, userAgent: string): Promise<Clicker | null> {
  if (BOARD_VISIT_BOT.test(userAgent)) return null
  const candidateId = await signedInCandidate()
  if (candidateId) return { candidateId }
  const leadId = await subscriberOf(subToken)
  return leadId ? { leadId } : null
}

/** The token an alert email's links carry (`nca`), so the board knows a click came from that subscriber. */
export const subscriberToken = (leadId: string, now = new Date()) => makeToken('board-sub', leadId, now)

// ── Recording a known Apply click ───────────────────────────────────────

type Facts = { title: string; companyName: string; url: string; locationCity: string | null; locationState: string | null; postedThroughInstitutionId: string | null; institutionScopeId: string | null }

const factsOf = memoTtl(10 * 60_000, (id: string) => id, (id: string) =>
  prisma.exclusiveJobPosting
    .findUnique({ where: { id }, select: { title: true, companyName: true, url: true, locationCity: true, locationState: true, postedThroughInstitutionId: true, institutionScopeId: true } })
    .catch(() => null) as Promise<Facts | null>,
)

const regionOfOrg = memoTtl(60 * 60_000, (id: string) => id, async (id: string): Promise<RegionConfig | null> => {
  const inst = await prisma.institution.findUnique({ where: { id }, select: { slug: true, enabledFeatures: true } }).catch(() => null)
  if (!inst) return null
  return REGIONS.find((r) => r.ownerSlug === inst.slug) ?? regionForOrg(inst.enabledFeatures)
})

const ownerIdOf = memoTtl(60 * 60_000, (slug: string) => slug, (slug: string) =>
  prisma.institution.findUnique({ where: { slug }, select: { id: true } }).then((r) => r?.id ?? null).catch(() => null),
)

/** The My jobs row for a member's click, as the job page's Apply button makes it (find-my-job/actions.ts recordJobClick). */
async function trackClick(candidateId: string, postingId: string, f: Facts, now: Date): Promise<string | null> {
  try {
    const t = await prisma.trackedJob.upsert({
      where: { candidateId_source_sourceId: { candidateId, source: 'job_board', sourceId: postingId } },
      create: { candidateId, source: 'job_board', sourceId: postingId, title: f.title.slice(0, 300), companyName: f.companyName, url: f.url, firstClickedAt: now, lastClickedAt: now },
      update: { lastClickedAt: now },
      select: { id: true, firstClickedAt: true },
    })
    if (!t.firstClickedAt) await prisma.trackedJob.update({ where: { id: t.id }, data: { firstClickedAt: now } })
    return t.id
  } catch {
    return null
  }
}

async function upsertAsk(institutionId: string, postingId: string, who: Clicker, now: Date): Promise<boolean> {
  const key = whoKey(who)
  const f = await factsOf(postingId)
  if (!key || !f || f.institutionScopeId) return false
  const region = await regionOfOrg(institutionId)
  const county = region ? regionCountyOf(region, f.locationState, f.locationCity) : null
  const tracked = who.candidateId ? await trackClick(who.candidateId, postingId, f, now) : null
  await prisma.$executeRaw`
    INSERT INTO "BoardApplyAsk" ("id", "institutionId", "postingId", "who", "candidateId", "leadId", "trackedJobId", "title", "companyName", "countyFips", "firstClickedAt", "lastClickedAt")
    VALUES (${randomUUID()}, ${institutionId}, ${postingId}, ${key}, ${who.candidateId ?? null}, ${who.leadId ?? null}, ${tracked}, ${f.title.slice(0, 200)}, ${f.companyName.slice(0, 200)}, ${county}, ${now}, ${now})
    ON CONFLICT ("institutionId", "postingId", "who") DO UPDATE SET "lastClickedAt" = ${now}, "trackedJobId" = COALESCE("BoardApplyAsk"."trackedJobId", EXCLUDED."trackedJobId")`
  return true
}

/**
 * A known person's Apply click from a region board (the board's beacon, /api/region-board/<region>/job-event). Jobs posted through
 * an organization's board are recorded by their own beacon (recordKnownPostedApply), never twice. Fails soft.
 */
export async function recordKnownRegionApply(regionSlug: string, postingId: string, who: Clicker, now = new Date()): Promise<boolean> {
  try {
    const region = regionBySlug(regionSlug)
    if (!region?.ownerSlug) return false
    const inst = await ownerIdOf(region.ownerSlug)
    const f = await factsOf(postingId)
    if (!inst || !f || f.postedThroughInstitutionId) return false
    return await upsertAsk(inst, postingId, who, now)
  } catch (e) {
    return quiet('record region apply', false)(e)
  }
}

/** A known person's Apply click on a job posted through an organization's board (/api/board-jobs/<id>/event). Fails soft. */
export async function recordKnownPostedApply(postingId: string, who: Clicker, now = new Date()): Promise<boolean> {
  try {
    const f = await factsOf(postingId)
    if (!f?.postedThroughInstitutionId) return false
    return await upsertAsk(f.postedThroughInstitutionId, postingId, who, now)
  } catch (e) {
    return quiet('record posted apply', false)(e)
  }
}

// ── Asking: the member's Tuesday email ──────────────────────────────────

type AskDbRow = AskRow & { trackedJobId: string | null; institutionId: string; leadId: string | null }

const askSelect = { id: true, postingId: true, title: true, companyName: true, lastClickedAt: true, askedAt: true, answer: true, trackedJobId: true, institutionId: true, leadId: true } as const

export interface MemberAsk { askId: string; trackedJobId: string; title: string; companyName: string | null }

/** A member's board jobs to ask about this week (at most three), skipping any they already answered or logged in My jobs. */
export async function memberAsks(candidateId: string, now = new Date()): Promise<MemberAsk[]> {
  try {
    const rows: AskDbRow[] = await prisma.boardApplyAsk.findMany({
      where: { candidateId, answer: null, askedAt: null, lastClickedAt: { gte: new Date(now.getTime() - ASK_WINDOW_DAYS * DAY) } },
      orderBy: { lastClickedAt: 'desc' },
      take: 20,
      select: askSelect,
    })
    if (!rows.length) return []
    const tids = rows.map((r) => r.trackedJobId).filter((x): x is string => !!x)
    const tracked = tids.length
      ? await prisma.trackedJob.findMany({ where: { id: { in: tids }, candidateId }, select: { id: true, sourceId: true, promptAnswer: true, jobPostingId: true, appliedVia: true, dismissedAt: true } })
      : []
    const open = new Map(tracked.filter((t) => !t.promptAnswer && !t.jobPostingId && !t.appliedVia && !t.dismissedAt).map((t) => [t.id, t]))
    const skip = new Set(tracked.filter((t) => !open.has(t.id)).map((t) => t.sourceId))
    return pickAsks(rows.filter((r) => r.trackedJobId && open.has(r.trackedJobId)), now, skip).map((r) => ({ askId: r.id, trackedJobId: r.trackedJobId!, title: r.title, companyName: r.companyName }))
  } catch (e) {
    return quiet('member asks', [] as MemberAsk[])(e)
  }
}

/** After the email went out: these jobs are never asked about again. */
export async function markAsked(askIds: string[], now = new Date()): Promise<void> {
  if (!askIds.length) return
  await prisma.boardApplyAsk.updateMany({ where: { id: { in: askIds }, askedAt: null }, data: { askedAt: now } }).catch(quiet('mark asked', null))
}

/**
 * The member answered "Did you apply?" (the email's page, or Home): the board asks for those jobs take the answer, once.
 * `promptAnswer`: My jobs' answer (applied, not_yet, not_interested).
 */
export async function syncMemberAnswer(candidateId: string, postingIds: string[], promptAnswer: string, now = new Date()): Promise<void> {
  if (!postingIds.length) return
  try {
    const answer = askAnswerOf(promptAnswer)
    // Unanswered asks take the answer; a later "Yes, I applied" (on Home, after "Not yet") replaces an earlier No.
    const open = answer === 'yes' ? [{ answer: null }, { answer: 'no' }] : [{ answer: null }]
    const rows = await prisma.boardApplyAsk.findMany({ where: { candidateId, postingId: { in: postingIds.slice(0, 10) }, OR: open }, take: 20, select: { id: true, postingId: true, institutionId: true } })
    if (!rows.length) return
    await prisma.boardApplyAsk.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { answer, answeredAt: now } })
    for (const r of rows) captureServerEvent(candidateId, 'apply_confirmation_answered', { postingId: r.postingId, answer, institutionId: r.institutionId, who: 'member' })
  } catch (e) {
    quiet('sync member answer', null)(e)
  }
}

// ── Asking: the subscriber's weekly region job alert ────────────────────

export interface SubscriberAsk { askId: string; job: string; yesUrl: string; noUrl: string }

/** For each due subscriber, the jobs to ask about in this week's alert email (one read for the whole run). */
export async function subscriberAsks(leads: { id: string; region: string }[], now = new Date()): Promise<Map<string, SubscriberAsk[]>> {
  const out = new Map<string, SubscriberAsk[]>()
  if (!leads.length) return out
  try {
    const rows: AskDbRow[] = await prisma.boardApplyAsk.findMany({
      where: { leadId: { in: leads.map((l) => l.id).slice(0, 2000) }, answer: null, askedAt: null, lastClickedAt: { gte: new Date(now.getTime() - ASK_WINDOW_DAYS * DAY) } },
      take: 5000,
      select: askSelect,
    })
    const region = new Map(leads.map((l) => [l.id, l.region]))
    const by = new Map<string, AskDbRow[]>()
    for (const r of rows) if (r.leadId) by.set(r.leadId, [...(by.get(r.leadId) ?? []), r])
    for (const [leadId, list] of by) {
      const picked = pickAsks(list, now)
      if (picked.length) out.set(leadId, picked.map((r) => ({ askId: r.id, job: `${r.title}${r.companyName ? ` at ${r.companyName}` : ''}`, yesUrl: askAnswerUrl(region.get(leadId)!, r.id, 'yes', now), noUrl: askAnswerUrl(region.get(leadId)!, r.id, 'no', now) })))
    }
    return out
  } catch (e) {
    return quiet('subscriber asks', out)(e)
  }
}

/** The page that saves a subscriber's answer on its button (the link alone records nothing). */
export const askAnswerUrl = (region: string, askId: string, a: AskAnswer, now = new Date()) =>
  `${APP_URL()}/jobs/region/${encodeURIComponent(region)}/applied?t=${encodeURIComponent(makeToken('board-ask', askId, now))}&a=${a}`

export interface AskForPage { id: string; job: string; answer: string | null }

/** The ask behind a subscriber's signed link, or null when the link is wrong or expired. */
export async function askForPage(token: string | null | undefined): Promise<AskForPage | null> {
  const id = readToken('board-ask', token)
  if (!id) return null
  const r = await prisma.boardApplyAsk.findUnique({ where: { id }, select: { id: true, title: true, companyName: true, answer: true, leadId: true } }).catch(() => null)
  if (!r?.leadId) return null
  return { id: r.id, job: `${r.title}${r.companyName ? ` at ${r.companyName}` : ''}`, answer: r.answer }
}

/** "Yes, I applied" / "No" on the subscriber's page. The first answer's time is kept; a changed answer replaces the answer. */
export async function answerSubscriberAsk(token: string, answer: string, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isAskAnswer(answer)) return { ok: false, error: 'Pick Yes or No.' }
  const id = readToken('board-ask', token)
  if (!id) return { ok: false, error: 'This link has expired. Your next job email will ask again if there is anything to ask.' }
  try {
    const r = await prisma.boardApplyAsk.findUnique({ where: { id }, select: { id: true, postingId: true, institutionId: true, leadId: true, answeredAt: true } })
    if (!r?.leadId) return { ok: false, error: 'We could not find that job. It may have been removed.' }
    await prisma.boardApplyAsk.update({ where: { id }, data: { answer, answeredAt: r.answeredAt ?? now } })
    captureServerEvent(`lead:${r.leadId}`, 'apply_confirmation_answered', { postingId: r.postingId, answer, institutionId: r.institutionId, who: 'subscriber' })
    return { ok: true }
  } catch {
    return { ok: false, error: 'That didn’t go through. Try again in a minute.' }
  }
}

// ── The grant report ────────────────────────────────────────────────────

/** "Yes, I applied" answers to the organization's board asks, answered in the window. */
export async function confirmedApplications(institutionId: string, from: Date, to: Date): Promise<{ at: Date; county: string | null }[]> {
  const rows = await prisma.boardApplyAsk
    .findMany({ where: { institutionId, answer: 'yes', answeredAt: { gte: from, lt: to } }, take: 50_000, select: { answeredAt: true, countyFips: true } })
    .catch(quiet('confirmed applications', [] as { answeredAt: Date | null; countyFips: string | null }[]))
  return rows.filter((r) => r.answeredAt).map((r) => ({ at: r.answeredAt!, county: r.countyFips }))
}

/** Member employers' answers to the monthly "Did you hire anyone?", up to `to`. */
export async function hireReports(institutionId: string, to: Date): Promise<HireReportRow[]> {
  return prisma.employerHireReport
    .findMany({ where: { institutionId, answeredAt: { lt: to } }, take: 10_000, select: { answer: true, memberId: true, postingId: true, answeredAt: true, countyFips: true } })
    .catch(quiet('hire reports', [] as HireReportRow[]))
}

// ── "Employers viewed your profile" ─────────────────────────────────────

export interface ViewerContext {
  mode: string
  isNcAdmin: boolean
  userId: string
  staffSeats: number
  employerProfileId: string | null
  institution: { id: string; isDemo: boolean }
}

/**
 * A signed-in employer opened the shared Dossiers: one row per employer, person and day (duplicates skipped). Only real employer
 * logins count (countsAsEmployerView), and never the employer's own profile if they are also a member. Fails soft.
 */
export async function recordDossierViews(ctx: ViewerContext, memberIds: string[], now = new Date()): Promise<void> {
  if (!memberIds.length || !ctx.employerProfileId) return
  try {
    const employer = await prisma.employerProfile.findUnique({ where: { id: ctx.employerProfileId }, select: { isSampleData: true, userId: true } })
    if (!countsAsEmployerView({ mode: ctx.mode, isNcAdmin: ctx.isNcAdmin, isDemo: ctx.institution.isDemo, staffSeats: ctx.staffSeats, employerProfileId: ctx.employerProfileId, sampleEmployer: !!employer?.isSampleData })) return
    const members = await prisma.institutionMember.findMany({
      where: { institutionId: ctx.institution.id, id: { in: memberIds.slice(0, 500) }, candidateId: { not: null } },
      select: { candidateId: true, candidate: { select: { userId: true, isSampleData: true } } },
    })
    const day = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`)
    const data = members
      .filter((m) => m.candidate && !m.candidate.isSampleData && m.candidate.userId !== ctx.userId && m.candidate.userId !== employer?.userId)
      .map((m) => ({ employerProfileId: ctx.employerProfileId!, candidateId: m.candidateId!, day, institutionId: ctx.institution.id }))
    if (!data.length) return
    const r = await prisma.employerProfileView.createMany({ data, skipDuplicates: true })
    if (r.count > 0) captureServerEvent(ctx.userId, 'profile_viewed_by_employer', { companyId: ctx.employerProfileId, institutionId: ctx.institution.id, people: r.count })
  } catch (e) {
    quiet('record views', null)(e)
  }
}

/** Distinct employers that viewed the member's shared profile in the last 7 days, and the region to name them by. */
export async function profileViewsFor(candidateId: string, now = new Date()): Promise<{ count: number; regionName: string | null }> {
  try {
    const rows = await prisma.employerProfileView.findMany({
      where: { candidateId, day: { gte: new Date(now.getTime() - 7 * DAY) } },
      take: 50,
      select: { employerProfileId: true, institutionId: true },
    })
    if (!rows.length) return { count: 0, regionName: null }
    const own = await prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { userId: true } })
    const mine = own ? await prisma.employerProfile.findMany({ where: { userId: own.userId }, select: { id: true }, take: 5 }) : []
    const count = distinctViewers(rows, new Set(mine.map((m) => m.id)))
    const insts = [...new Set(rows.map((r) => r.institutionId))]
    const region = insts.length === 1 ? await regionOfOrg(insts[0]) : null
    return { count, regionName: region?.name ?? null }
  } catch (e) {
    return quiet('profile views', { count: 0, regionName: null })(e)
  }
}

// ── The employer's monthly "Did you hire anyone?" ───────────────────────

/** The signed id of one company's question for one month. */
export const hireCheckId = (memberCompanyId: string, monthKey: string) => `${memberCompanyId}_${monthKey}`

/** Yes and No links for the monthly note (both open a page; nothing is recorded on the link). */
export function hireCheckLinks(base: string, memberCompanyId: string, monthKey: string, now = new Date()): { yesUrl: string; noUrl: string } {
  const t = encodeURIComponent(makeToken('hire-check', hireCheckId(memberCompanyId, monthKey), now))
  return { yesUrl: `${base}/hire-check?t=${t}&a=yes`, noUrl: `${base}/hire-check?t=${t}&a=no` }
}

export interface HireCheckPage {
  memberCompanyId: string
  companyName: string
  institutionId: string
  month: string
  jobs: { id: string; title: string }[]
  people: { memberId: string; name: string }[]
  answered: { yes: number; no: boolean }
}

function parseHireId(id: string): { memberCompanyId: string; month: string } | null {
  const m = id.match(/^(.+)_(\d{4}-\d{2})$/)
  return m ? { memberCompanyId: m[1], month: m[2] } : null
}

/**
 * The page behind the link: the company, its board jobs of the last 120 days (titles only), and the people it was introduced to
 * (accepted introductions). Null when the link is wrong, expired, or for another organization.
 */
export async function hireCheckFor(slug: string, token: string | null | undefined): Promise<HireCheckPage | null> {
  const id = readToken('hire-check', token)
  const parsed = id ? parseHireId(id) : null
  if (!parsed) return null
  try {
    const c = await prisma.memberCompany.findUnique({ where: { id: parsed.memberCompanyId }, select: { id: true, name: true, institutionId: true, employerProfileId: true, institution: { select: { slug: true } } } })
    if (!c || c.institution.slug !== slug) return null
    const { companyPostingIds } = await import('@/lib/workforce/relocation-network-server')
    const ids = await companyPostingIds(c.institutionId, c).catch(() => [] as string[])
    const [jobs, intros, answers] = await Promise.all([
      ids.length ? prisma.exclusiveJobPosting.findMany({ where: { id: { in: ids.slice(0, 100) } }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, title: true } }) : Promise.resolve([]),
      c.employerProfileId
        ? prisma.dossierIntroRequest.findMany({ where: { institutionId: c.institutionId, employerProfileId: c.employerProfileId, status: 'ACCEPTED' }, take: 200, select: { memberId: true, member: { select: { firstName: true, lastName: true } } } })
        : Promise.resolve([]),
      prisma.employerHireReport.findMany({ where: { memberCompanyId: c.id, month: parsed.month }, take: 100, select: { answer: true } }).catch(() => [] as { answer: string }[]),
    ])
    return {
      memberCompanyId: c.id,
      companyName: c.name,
      institutionId: c.institutionId,
      month: parsed.month,
      jobs,
      people: intros.map((i) => ({ memberId: i.memberId, name: [i.member.firstName, i.member.lastName].filter(Boolean).join(' ') || 'Someone you were introduced to' })),
      answered: { yes: answers.filter((a) => a.answer === 'yes').length, no: answers.some((a) => a.answer === 'no') },
    }
  } catch (e) {
    return quiet('hire check page', null)(e)
  }
}

export interface HireCheckInput { answer: string; postingId?: string | null; memberId?: string | null; startMonth?: string | null }

/** "Send" on the hire page: a No, or a Yes with a job and, optionally, the person and start month. */
export async function saveHireCheck(slug: string, token: string, input: HireCheckInput, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const page = await hireCheckFor(slug, token)
  if (!page) return { ok: false, error: 'This link has expired. Next month’s note will carry a new one, or reply to the email.' }
  if (!isAskAnswer(input.answer)) return { ok: false, error: 'Pick Yes or No.' }
  const job = input.postingId ? page.jobs.find((j) => j.id === input.postingId) ?? null : null
  const person = input.memberId ? page.people.find((p) => p.memberId === input.memberId) ?? null : null
  if (input.answer === 'yes' && !job) return { ok: false, error: 'Pick the job you filled, so we can count it.' }
  if (input.memberId && !person) return { ok: false, error: 'Pick the person from the list, or leave it blank.' }
  const startMonth = input.startMonth ? cleanHireMonth(input.startMonth, now) : null
  if (input.startMonth && !startMonth) return { ok: false, error: 'Pick a start month in the last year.' }
  try {
    if (input.answer === 'yes' && person) {
      const dup = await prisma.employerHireReport.findFirst({ where: { memberCompanyId: page.memberCompanyId, memberId: person.memberId, answer: 'yes' }, select: { id: true } })
      if (dup) return { ok: true }
    }
    if (input.answer === 'no' && page.answered.no) return { ok: true }
    let county: string | null = null
    if (job) {
      const f = await factsOf(job.id)
      const region = await regionOfOrg(page.institutionId)
      county = f && region ? regionCountyOf(region, f.locationState, f.locationCity) : null
    }
    await prisma.employerHireReport.create({
      data: {
        id: randomUUID(), institutionId: page.institutionId, memberCompanyId: page.memberCompanyId, month: page.month, answer: input.answer,
        postingId: job?.id ?? null, jobTitle: job?.title.slice(0, 200) ?? null, memberId: person?.memberId ?? null, startMonth, countyFips: county, answeredAt: now,
      },
    })
    captureServerEvent(`company:${page.memberCompanyId}`, 'employer_hire_check_answered', { companyId: page.memberCompanyId, institutionId: page.institutionId, answer: input.answer, withPerson: !!person, month: page.month, postingId: job?.id ?? null })
    return { ok: true }
  } catch (e) {
    quiet('save hire check', null)(e)
    return { ok: false, error: 'That didn’t go through. Try again in a minute.' }
  }
}
