import 'server-only'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { signLink, verifyLink } from '@/lib/email/signed-links'
import { orgAppUrl } from '@/lib/org-hosts'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { EMPLOYER_TAG } from '@/lib/higher-ed/employers'
import { isHiringPlan, type HiringPlanKey } from '@/lib/employer/hiring-plans'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { loadApplyPrompts } from '@/lib/jobs/my-jobs-data'
import { queueApplicantFlagged } from '@/lib/warn/webhooks'
import {
  OFFER_WINDOW_DAYS, NUDGE_AFTER_DAYS, displayName, dossierLinkOpen, followUpNote, isLive, needsNudge, needsSeenLine, sameCompany,
  showSeenOnHome, takesFlags, weeklyNoticed, type WeeklyNoticedInput,
} from './rules'

// Get noticed, the reads and writes (rules and why: ./rules.ts). Every function is fail-soft: until
// prisma/manual/2026-12-21-get-noticed.sql is applied, nothing is offered and nothing is added to an email.
//
// Data use (narrow rows only; no posting text is ever read):
//  - "Did you apply?" Yes: one posting row (~200 B), up to 10 member companies by name (~150 B) and their plan rows.
//  - Home: the person's flags (at most 20, ~300 B) and up to 3 recently answered tracked jobs. Under 10 KB a Home view.
//  - Tuesday candidate email: the same per member, only for members with flags or a prompt (a few KB each).
//  - Tuesday employer email: the employer's unsent flags (at most 25, ~300 B) and the people's names.
//  - Dossier page: one flag, one profile (~3 KB with the positioning statement).
// Well under 0.01 GB a day at today's volume (330 Apply clicks a month).

const DAY = 86_400_000
const FLAG_SIG = 'flag-dossier'

export interface FlagTarget {
  memberCompanyId: string
  institutionId: string
  employerProfileId: string
  companyName: string
}

type PlanFlag = { memberCompanyId: string; plan: string; flagDigest: boolean | null }

/** Plan and "Tell me" setting for member companies; missing rows (or the column, before the SQL) read as Free with no choice. */
async function planFlags(ids: string[]): Promise<Map<string, { plan: HiringPlanKey; flagDigest: boolean | null }>> {
  if (!ids.length) return new Map()
  try {
    const rows = await prisma.$queryRaw<PlanFlag[]>`
      SELECT "memberCompanyId", "plan", "flagDigest" FROM "EmployerPlanSetting" WHERE "memberCompanyId" IN (${Prisma.join(ids)}) LIMIT 50`
    return new Map(rows.map((r) => [r.memberCompanyId, { plan: isHiringPlan(r.plan) ? r.plan : 'FREE', flagDigest: r.flagDigest }]))
  } catch {
    return new Map()
  }
}

/** Is the employer of this board job a member company that takes flags? The job's own employer login first, then its name. */
export async function flagTargetFor(postingId: string): Promise<FlagTarget | null> {
  try {
    const job = await prisma.exclusiveJobPosting.findUnique({
      where: { id: postingId },
      select: { companyName: true, addedBy: true, submittedByEmployerId: true, institutionScopeId: true, postedThroughInstitutionId: true },
    })
    if (!job) return null
    const profileId = job.submittedByEmployerId ?? (job.addedBy.startsWith(EMPLOYER_TAG) ? job.addedBy.slice(EMPLOYER_TAG.length) : null)
    const first = normalizeOrgName(job.companyName).split(' ')[0]
    const or: Prisma.MemberCompanyWhereInput[] = []
    if (profileId) or.push({ employerProfileId: profileId })
    if (first && first.length >= 2) or.push({ name: { startsWith: first, mode: 'insensitive' } })
    if (!or.length) return null
    const companies = await prisma.memberCompany.findMany({
      where: { employerProfileId: { not: null }, isSampleData: false, OR: or },
      take: 10,
      select: { id: true, institutionId: true, employerProfileId: true, name: true },
    })
    const matches = companies.filter((c) => (profileId && c.employerProfileId === profileId) || sameCompany(job.companyName, c.name))
    if (!matches.length) return null
    const plans = await planFlags(matches.map((c) => c.id))
    const home = job.institutionScopeId ?? job.postedThroughInstitutionId
    const ordered = [...matches].sort((a, b) => Number(b.institutionId === home) - Number(a.institutionId === home))
    const pick = ordered.find((c) => takesFlags({ employerProfileId: c.employerProfileId, plan: plans.get(c.id)?.plan ?? 'FREE', flagDigest: plans.get(c.id)?.flagDigest ?? null }))
    return pick ? { memberCompanyId: pick.id, institutionId: pick.institutionId, employerProfileId: pick.employerProfileId!, companyName: pick.name } : null
  } catch (e) {
    console.error('[get-noticed] target lookup failed', postingId, e)
    return null
  }
}

export interface FlagOffer {
  trackedJobId: string
  title: string
  companyName: string
}

/** After "Yes, I applied": which of these jobs can be flagged to their employer (no decision taken yet). */
export async function offersFor(candidateId: string, trackedJobIds: string[]): Promise<FlagOffer[]> {
  if (!trackedJobIds.length) return []
  try {
    const [tracked, decided] = await Promise.all([
      prisma.trackedJob.findMany({ where: { id: { in: trackedJobIds.slice(0, 10) }, candidateId, source: 'job_board' }, select: { id: true, sourceId: true, title: true } }),
      prisma.applicationFlag.findMany({ where: { candidateId, trackedJobId: { in: trackedJobIds } }, select: { trackedJobId: true } }),
    ])
    const done = new Set(decided.map((d) => d.trackedJobId))
    const out: FlagOffer[] = []
    for (const t of tracked.filter((x) => !done.has(x.id)).slice(0, 3)) {
      const target = await flagTargetFor(t.sourceId)
      if (target) out.push({ trackedJobId: t.id, title: t.title, companyName: target.companyName })
    }
    return out
  } catch {
    return []
  }
}

/** The employer's signed link to one flagged Dossier, on the organization's portal address. */
export async function dossierUrl(flagId: string, institutionId: string): Promise<string | null> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { slug: true, orgType: true } })
  if (!inst) return null
  return orgAppUrl(inst.slug, orgHostKindOf(inst.orgType), `/flagged/${flagId}?s=${encodeURIComponent(signLink(FLAG_SIG, flagId))}`)
}

type FlagResult = { ok: true; companyName: string } | { ok: false; error: string }

/** "Let <company> know, and share my Dossier with them": the flag, the tracker row (New) and the employer's webhook. */
export async function flagApplication(candidateId: string, trackedJobId: string): Promise<FlagResult> {
  const t = await prisma.trackedJob.findFirst({
    where: { id: trackedJobId, candidateId, source: 'job_board' },
    select: { id: true, sourceId: true, title: true, promptAnswer: true, appliedVia: true, lastClickedAt: true, firstClickedAt: true, promptAnsweredAt: true },
  })
  if (!t) return { ok: false, error: 'We could not find that job. Refresh the page and try again.' }
  if (t.promptAnswer !== 'applied' && !t.appliedVia) return { ok: false, error: 'Tell us you applied first, then you can let the employer know.' }
  const target = await flagTargetFor(t.sourceId)
  if (!target) return { ok: false, error: 'This employer isn’t taking notes from the board right now. Your application is still logged in My jobs.' }
  const now = new Date()
  const appliedAt = t.lastClickedAt ?? t.firstClickedAt ?? t.promptAnsweredAt ?? now
  try {
    const existing = await prisma.applicationFlag.findUnique({ where: { trackedJobId }, select: { id: true, consentAt: true, withdrawnAt: true } })
    if (existing && isLive(existing)) return { ok: true, companyName: target.companyName }
    const flag = await prisma.applicationFlag.upsert({
      where: { trackedJobId },
      create: {
        candidateId, trackedJobId, postingId: t.sourceId, memberCompanyId: target.memberCompanyId, institutionId: target.institutionId,
        employerProfileId: target.employerProfileId, jobTitle: t.title, companyName: target.companyName, appliedAt, consentAt: now,
      },
      update: { consentAt: now, declinedAt: null, withdrawnAt: null, seenAt: null, seenToldAt: null, nudgeSentAt: null, digestSentAt: null },
      select: { id: true },
    })
    const person = await prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { firstName: true, lastName: true } })
    const name = displayName(person?.firstName, person?.lastName)
    const applicantId = await addTrackerRow(flag.id, t.sourceId, target, name)
    if (applicantId) await prisma.applicationFlag.update({ where: { id: flag.id }, data: { employerApplicantId: applicantId } })
    const url = await dossierUrl(flag.id, target.institutionId)
    await queueApplicantFlagged(target.memberCompanyId, { flagId: flag.id, name, jobTitle: t.title, jobId: t.sourceId, appliedAt: appliedAt.toISOString(), dossierUrl: url }).catch((e) =>
      console.error('[get-noticed] webhook queue failed', flag.id, e),
    )
    captureServerEvent(candidateId, 'application_flagged', { flagId: flag.id, jobId: t.sourceId, trackedJobId, memberCompanyId: target.memberCompanyId, institutionId: target.institutionId, trackerRow: !!applicantId })
    return { ok: true, companyName: target.companyName }
  } catch (e) {
    console.error('[get-noticed] flag failed', trackedJobId, e)
    return { ok: false, error: 'That didn’t go through. Try again in a minute.' }
  }
}

/** The flagged person in the employer's applicant tracker, stage New, source FLAGGED. Null when the tracker is not there yet. */
async function addTrackerRow(flagId: string, postingId: string, target: FlagTarget, name: string): Promise<string | null> {
  const id = randomUUID()
  try {
    await prisma.$executeRaw`
      INSERT INTO "EmployerApplicant" ("id", "postingId", "employerProfileId", "memberCompanyId", "institutionId", "name", "stage", "source", "updatedBy", "updatedAt")
      VALUES (${id}, ${postingId}, ${target.employerProfileId}, ${target.memberCompanyId}, ${target.institutionId}, ${name}, 'NEW', 'FLAGGED', ${`flag:${flagId}`}, now())`
    return id
  } catch (e) {
    console.error('[get-noticed] tracker row failed', flagId, e)
    return null
  }
}

/** "No thanks": the offer is not shown again for this job. */
export async function declineOffer(candidateId: string, trackedJobId: string): Promise<boolean> {
  const t = await prisma.trackedJob.findFirst({ where: { id: trackedJobId, candidateId, source: 'job_board' }, select: { id: true, sourceId: true, title: true, lastClickedAt: true } })
  if (!t) return false
  const target = await flagTargetFor(t.sourceId)
  if (!target) return true
  try {
    await prisma.applicationFlag.upsert({
      where: { trackedJobId },
      create: { candidateId, trackedJobId, postingId: t.sourceId, memberCompanyId: target.memberCompanyId, institutionId: target.institutionId, employerProfileId: target.employerProfileId, jobTitle: t.title, companyName: target.companyName, appliedAt: t.lastClickedAt ?? new Date(), declinedAt: new Date() },
      update: {},
    })
    return true
  } catch {
    return false
  }
}

/** Stop sharing: the Dossier link stops working, the tracker row goes, nothing more is sent. */
export async function withdrawFlag(candidateId: string, flagId: string): Promise<{ companyName: string } | null> {
  const f = await prisma.applicationFlag.findFirst({ where: { id: flagId, candidateId }, select: { id: true, companyName: true, employerApplicantId: true } })
  if (!f) return null
  await prisma.applicationFlag.update({ where: { id: f.id }, data: { withdrawnAt: new Date() } })
  if (f.employerApplicantId) {
    await prisma.$executeRaw`DELETE FROM "EmployerApplicant" WHERE "id" = ${f.employerApplicantId} AND "source" = 'FLAGGED'`.catch(() => 0)
  }
  return { companyName: f.companyName }
}

// ── The job seeker's side: Home and the weekly email ─────────────────────

export interface HomeNoticed {
  offers: FlagOffer[]
  seen: { id: string; companyName: string; jobTitle: string; seenOn: string }[]
  nudges: { id: string; companyName: string; jobTitle: string; subject: string; body: string }[]
}

const EMPTY: HomeNoticed = { offers: [], seen: [], nudges: [] }
const shortDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Home's lines: open offers, "viewed by", and the follow-up note a week after a flag with no view. */
export async function homeNoticed(candidateId: string, now = new Date()): Promise<HomeNoticed> {
  try {
    const [flags, answered, person] = await Promise.all([
      prisma.applicationFlag.findMany({ where: { candidateId }, orderBy: { createdAt: 'desc' }, take: 20 }),
      prisma.trackedJob.findMany({
        where: { candidateId, source: 'job_board', promptAnswer: 'applied', promptAnsweredAt: { gte: new Date(now.getTime() - OFFER_WINDOW_DAYS * DAY) } },
        orderBy: { promptAnsweredAt: 'desc' },
        take: 5,
        select: { id: true },
      }),
      prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { firstName: true, lastName: true } }),
    ])
    const decided = new Set(flags.map((f) => f.trackedJobId))
    const open = answered.map((a) => a.id).filter((id) => !decided.has(id))
    const offers = open.length ? await offersFor(candidateId, open) : []
    const seen = flags.filter((f) => showSeenOnHome(f, now)).slice(0, 3).map((f) => ({ id: f.id, companyName: f.companyName, jobTitle: f.jobTitle, seenOn: shortDay(f.seenAt!) }))
    const nudges = flags
      .filter((f) => isLive(f) && !f.seenAt && now.getTime() - f.consentAt!.getTime() >= NUDGE_AFTER_DAYS * DAY && now.getTime() - f.consentAt!.getTime() <= 30 * DAY)
      .slice(0, 1)
      .map((f) => ({ id: f.id, companyName: f.companyName, jobTitle: f.jobTitle, ...followUpNote({ firstName: person?.firstName ?? null, lastName: person?.lastName ?? null, jobTitle: f.jobTitle, companyName: f.companyName, appliedAt: f.appliedAt }) }))
    return { offers, seen, nudges }
  } catch {
    return EMPTY
  }
}

/** The weekly email's lines for one member, and what to mark once it is sent. Null: nothing to add. */
export async function weeklyNoticedFor(candidateId: string, firstName: string | null, now = new Date()): Promise<{ lines: WeeklyNoticedInput; seenIds: string[]; nudgeId: string | null } | null> {
  try {
    const [prompts, flags, person] = await Promise.all([
      loadApplyPrompts(candidateId, now).catch(() => []),
      prisma.applicationFlag.findMany({ where: { candidateId, consentAt: { not: null }, withdrawnAt: null }, orderBy: { consentAt: 'asc' }, take: 20 }),
      prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { lastName: true } }),
    ])
    const p = prompts[0]
    const seen = flags.filter((f) => needsSeenLine(f))
    const due = flags.find((f) => needsNudge(f, now)) ?? null
    const lines = weeklyNoticed({
      prompt: p ? { trackedJobId: p.trackedJobId, title: p.title, companyName: p.companyName } : null,
      seen: seen.map((f) => ({ id: f.id, companyName: f.companyName, jobTitle: f.jobTitle })),
      nudge: due ? { id: due.id, companyName: due.companyName, jobTitle: due.jobTitle, note: followUpNote({ firstName, lastName: person?.lastName ?? null, jobTitle: due.jobTitle, companyName: due.companyName, appliedAt: due.appliedAt }) } : null,
    })
    if (!lines) return null
    return { lines, seenIds: lines.seen.map((s) => s.id), nudgeId: lines.nudge?.id ?? null }
  } catch {
    return null
  }
}

/** After the weekly email went out: those "viewed" lines and that follow-up are not repeated. */
export async function markWeeklySent(seenIds: string[], nudgeId: string | null): Promise<void> {
  const now = new Date()
  try {
    if (seenIds.length) await prisma.applicationFlag.updateMany({ where: { id: { in: seenIds } }, data: { seenToldAt: now } })
    if (nudgeId) await prisma.applicationFlag.update({ where: { id: nudgeId }, data: { nudgeSentAt: now } })
  } catch (e) {
    console.error('[get-noticed] mark weekly failed', e)
  }
}

// ── The employer's side: the Dossier link, the Tuesday email, the tracker ─────────────

export interface FlaggedDossier {
  flagId: string
  name: string
  jobTitle: string
  companyName: string
  appliedAt: Date
  title: string | null
  years: number | null
  place: string | null
  summary: string | null
  linkedInUrl: string | null
  seenAt: Date | null
}

/** The Dossier behind a signed link, for that one company. Null when the signature is wrong, sharing stopped, or it is too old. */
export async function flaggedDossier(slug: string, flagId: string, sig: string | null | undefined): Promise<FlaggedDossier | null> {
  if (!verifyLink(sig, FLAG_SIG, flagId)) return null
  try {
    const f = await prisma.applicationFlag.findUnique({ where: { id: flagId } })
    if (!f || !dossierLinkOpen(f)) return null
    const inst = await prisma.institution.findUnique({ where: { slug }, select: { id: true } })
    if (!inst || inst.id !== f.institutionId) return null
    const c = await prisma.candidateProfile.findUnique({
      where: { id: f.candidateId },
      select: { firstName: true, lastName: true, resumeLatestJobTitle: true, yearsExperience: true, currentCity: true, currentState: true, positioningStatementText: true, linkedInUrl: true },
    })
    if (!c) return null
    return {
      flagId: f.id, name: displayName(c.firstName, c.lastName), jobTitle: f.jobTitle, companyName: f.companyName, appliedAt: f.appliedAt,
      title: c.resumeLatestJobTitle, years: c.yearsExperience, place: [c.currentCity, c.currentState].filter(Boolean).join(', ') || null,
      summary: c.positioningStatementText, linkedInUrl: c.linkedInUrl, seenAt: f.seenAt,
    }
  } catch {
    return null
  }
}

/** The employer opened it (from the page, in the browser, so a mail scanner fetching the link does not count). First time only. */
export async function markSeen(slug: string, flagId: string, sig: string): Promise<boolean> {
  const d = await flaggedDossier(slug, flagId, sig)
  if (!d) return false
  if (d.seenAt) return true
  const r = await prisma.applicationFlag.updateMany({ where: { id: flagId, seenAt: null }, data: { seenAt: new Date() } })
  if (r.count) {
    captureServerEvent('employer', 'flagged_dossier_seen', { flagId, slug })
    await tellOrgSeen(flagId, d.companyName, d.jobTitle)
  }
  return true
}

/**
 * The organization's "What's happening" feed (notifyOrg, src/lib/notifications/): an employer opened a Dossier shared from its board.
 * Never names the person. Once per flag; fail-soft.
 */
async function tellOrgSeen(flagId: string, companyName: string, jobTitle: string): Promise<void> {
  try {
    const f = await prisma.applicationFlag.findUnique({ where: { id: flagId }, select: { institutionId: true } })
    if (!f) return
    const { notifyOrg } = await import('@/lib/notifications/org-notifications')
    type Kind = Parameters<typeof notifyOrg>[1]['kind']
    await notifyOrg(f.institutionId, {
      // Not yet in ORG_NOTIFICATION_KINDS (src/lib/notifications/ is another build's): it shows under All, labelled "Update".
      kind: 'application_seen' as Kind,
      title: `${companyName} opened a candidate profile shared from your board`,
      body: `Someone who applied for ${jobTitle} asked us to let them know. The count is in your Employer report.`,
      href: '/workforce-hub/board?r=employer',
      dedupeKey: `application_seen:${flagId}`,
      meta: { flagId },
    })
  } catch (e) {
    console.error('[get-noticed] feed notice failed', e instanceof Error ? e.message : e)
  }
}

export interface EmployerDigestItem {
  id: string
  name: string
  jobTitle: string
  appliedAt: Date
  dossierUrl: string
}

/** The flagged applicants not yet in an employer email, for each member company this employer login works for. */
export async function employerDigestItems(employerProfileId: string): Promise<{ items: EmployerDigestItem[]; trackerUrl: string | null }> {
  try {
    const companies = await prisma.memberCompany.findMany({ where: { employerProfileId }, take: 5, select: { id: true, institutionId: true, institution: { select: { slug: true, orgType: true } } } })
    if (!companies.length) return { items: [], trackerUrl: null }
    const plans = await planFlags(companies.map((c) => c.id))
    const on = companies.filter((c) => takesFlags({ employerProfileId, plan: plans.get(c.id)?.plan ?? 'FREE', flagDigest: plans.get(c.id)?.flagDigest ?? null }))
    if (!on.length) return { items: [], trackerUrl: null }
    const flags = await prisma.applicationFlag.findMany({
      where: { memberCompanyId: { in: on.map((c) => c.id) }, digestSentAt: null, consentAt: { not: null }, withdrawnAt: null },
      orderBy: { appliedAt: 'asc' },
      take: 100,
      select: { id: true, candidateId: true, jobTitle: true, appliedAt: true, institutionId: true },
    })
    if (!flags.length) return { items: [], trackerUrl: null }
    const people = await prisma.candidateProfile.findMany({ where: { id: { in: [...new Set(flags.map((f) => f.candidateId))] } }, select: { id: true, firstName: true, lastName: true } })
    const byId = new Map(people.map((p) => [p.id, p]))
    const inst = new Map(on.map((c) => [c.institutionId, c.institution]))
    const items = flags.map((f) => {
      const i = inst.get(f.institutionId)!
      const p = byId.get(f.candidateId)
      return {
        id: f.id, name: displayName(p?.firstName, p?.lastName), jobTitle: f.jobTitle, appliedAt: f.appliedAt,
        dossierUrl: orgAppUrl(i.slug, orgHostKindOf(i.orgType), `/flagged/${f.id}?s=${encodeURIComponent(signLink(FLAG_SIG, f.id))}`),
      }
    })
    const first = on[0].institution
    return { items, trackerUrl: orgAppUrl(first.slug, orgHostKindOf(first.orgType), '/employer/applicants') }
  } catch {
    return { items: [], trackerUrl: null }
  }
}

export async function markDigestSent(flagIds: string[]): Promise<void> {
  if (!flagIds.length) return
  await prisma.applicationFlag.updateMany({ where: { id: { in: flagIds } }, data: { digestSentAt: new Date() } }).catch(() => undefined)
}

/** The tracker's flagged rows: the job each was for, whether the Dossier was opened, and its signed link. Keyed by EmployerApplicant id. */
export async function flaggedForTracker(memberCompanyId: string, slug: string, orgType: Parameters<typeof orgHostKindOf>[0]): Promise<Map<string, { postingId: string; jobTitle: string; seenAt: Date | null; appliedAt: Date; dossierUrl: string }>> {
  try {
    const rows = await prisma.applicationFlag.findMany({
      where: { memberCompanyId, consentAt: { not: null }, withdrawnAt: null, employerApplicantId: { not: null } },
      take: 500,
      select: { id: true, employerApplicantId: true, postingId: true, jobTitle: true, seenAt: true, appliedAt: true },
    })
    const kind = orgHostKindOf(orgType)
    return new Map(rows.map((r) => [r.employerApplicantId!, { postingId: r.postingId, jobTitle: r.jobTitle, seenAt: r.seenAt, appliedAt: r.appliedAt, dossierUrl: orgAppUrl(slug, kind, `/flagged/${r.id}?s=${encodeURIComponent(signLink(FLAG_SIG, r.id))}`) }]))
  } catch {
    return new Map()
  }
}

/** The employer's "Tell me when someone from the board applies" choice, saved on its plan row. */
export async function setFlagDigest(institutionId: string, memberCompanyId: string, on: boolean, by: string): Promise<{ ok: true } | { error: string }> {
  try {
    await prisma.$executeRaw`
      INSERT INTO "EmployerPlanSetting" ("memberCompanyId", "institutionId", "flagDigest", "setBy", "updatedAt")
      VALUES (${memberCompanyId}, ${institutionId}, ${on}, ${by}, now())
      ON CONFLICT ("memberCompanyId") DO UPDATE SET "flagDigest" = ${on}, "setBy" = ${by}, "updatedAt" = now()`
    return { ok: true }
  } catch (e) {
    console.error('[get-noticed] setting failed', memberCompanyId, e)
    return { error: 'This setting is not switched on yet. Nothing was changed; try again later or tell your NextChapter contact.' }
  }
}

/** The stored choice (null: the plan default). */
export async function flagDigestChoice(memberCompanyId: string): Promise<boolean | null> {
  return (await planFlags([memberCompanyId])).get(memberCompanyId)?.flagDigest ?? null
}

// ── Organization reporting: counts only ────────────────────────────

/** Applications flagged to member employers, and how many of those the employer opened, in a period. Counts only. */
export async function seenCounts(institutionId: string, from: Date, to: Date): Promise<{ flagged: number; seen: number } | null> {
  try {
    const [flagged, seen] = await Promise.all([
      prisma.applicationFlag.count({ where: { institutionId, consentAt: { gte: from, lt: to } } }),
      prisma.applicationFlag.count({ where: { institutionId, seenAt: { gte: from, lt: to } } }),
    ])
    return { flagged, seen }
  } catch {
    return null
  }
}
