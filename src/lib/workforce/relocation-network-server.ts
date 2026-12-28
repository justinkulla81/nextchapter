import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl, sharedLoad } from '@/lib/db/heavy'
import { captureServerEvent } from '@/lib/posthog/server'
import { isRoleAddress } from '@/lib/email/generic-address'
import { NOT_DELIVERABLE } from '@/lib/mailing/address-check'
import { sendOrgDraftEmail } from '@/lib/email/send-org-draft'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { readLocal } from './local'
import { readIntent, type MoveIntent } from './edo-attraction'
import { EMPLOYER_TAG } from '@/lib/higher-ed/employers'
import {
  RELOCATION_TAGS, SETTABLE_TAGS, buildMoverInterestRow, detectRelocationMention, relocationFeedItem,
  type JobTagRow, type MoverActivity, type MoverInterestRow, type RelocationFeedEvent, type RelocationTag, type SettableTag,
} from './relocation-network'

// The employer relocation network, database side (rules: relocation-network.ts). Every read is fail-soft: until
// prisma/manual/2026-12-21_employer_relocation_network.sql is applied, the tables are missing and each read returns empty.
//
// Data use (all small, keyed reads):
//   - job tags for a page of jobs: one primary-key read of ≤200 ids (~60 B a row), per list render;
//   - the "Open to relocators" id list: ≤5,000 tag ids + pledged employers' live job ids (≤500 each, ~30 B), read once per 10 minutes for the
//     whole site (shared data cache), not once per server instance (10,204 reads and 23M rows in the week to 2026-12-28);
//   - a job page: one indexed read of its tags and its employer's pledge (~200 B);
//   - the monthly report: an organization's movers (≤5,000 × ~80 B), each member employer's live job ids (≤500), and their clicks, saves
//     and applications (a few hundred rows), read once a month by the employer digest (mover-report-auto.ts) and when staff open it.
// Well under 0.05 GB a day at today's traffic.

const DAY = 86_400_000

const quiet = <T,>(fallback: T) => (e: unknown) => {
  console.warn('relocation network read failed (table not applied yet?):', e instanceof Error ? e.message.slice(0, 120) : e)
  return fallback
}

const isTag = (v: string): v is RelocationTag => (RELOCATION_TAGS as readonly string[]).includes(v)

// ── Tags ─────────────────────────────────────────────────────────────────

export async function tagsForPostings(ids: string[]): Promise<Map<string, JobTagRow[]>> {
  const out = new Map<string, JobTagRow[]>()
  if (!ids.length) return out
  const rows = await prisma.jobRelocationTag
    .findMany({ where: { postingId: { in: ids.slice(0, 500) } }, select: { postingId: true, tag: true, source: true, moveWithinMonths: true }, take: 1500 })
    .catch(quiet([] as { postingId: string; tag: string; source: string; moveWithinMonths: number | null }[]))
  for (const r of rows) {
    if (!isTag(r.tag)) continue
    out.set(r.postingId, [...(out.get(r.postingId) ?? []), { postingId: r.postingId, tag: r.tag, source: r.source as JobTagRow['source'], moveWithinMonths: r.moveWithinMonths }])
  }
  return out
}

/**
 * Set "Open to relocators" or "Remote, then move" on a job (the two exclude each other), or clear both (tag null). Only a job the
 * organization or its member employer posted, or a live public job, can be tagged; the caller checks who may tag it. Returns whether
 * the tag is new (for the feed), or an error.
 */
export async function setJobTag(a: { postingId: string; tag: SettableTag | null; months: number | null; source: 'employer' | 'staff'; institutionId: string; setBy: string }) {
  try {
    const others = SETTABLE_TAGS.filter((t) => t !== a.tag)
    const before = a.tag ? await prisma.jobRelocationTag.findUnique({ where: { postingId_tag: { postingId: a.postingId, tag: a.tag } }, select: { tag: true } }) : null
    await prisma.$transaction([
      prisma.jobRelocationTag.deleteMany({ where: { postingId: a.postingId, tag: { in: [...others] } } }),
      ...(a.tag
        ? [
            prisma.jobRelocationTag.upsert({
              where: { postingId_tag: { postingId: a.postingId, tag: a.tag } },
              create: { postingId: a.postingId, tag: a.tag, source: a.source, moveWithinMonths: a.tag === 'remote_then_move' ? a.months : null, institutionId: a.institutionId, setBy: a.setBy },
              update: { source: a.source, moveWithinMonths: a.tag === 'remote_then_move' ? a.months : null, institutionId: a.institutionId, setBy: a.setBy },
            }),
          ]
        : []),
    ])
    await forgetRelocatorIds()
    return { ok: true as const, isNew: !!a.tag && !before }
  } catch (e) {
    return { error: quiet('Relocation tags are not switched on yet. Try again after the next update.')(e) }
  }
}

/**
 * The import's detector: for jobs just created or changed, whose full text is in hand, mark "Relocation assistance mentioned" where the
 * posting says so. One insert by url (the unique index), no read of posting rows. A job whose text no longer says it keeps the tag
 * until its text is read again and changed; then the tag is removed.
 */
export async function recordRelocationMentions(jobs: { url: string; description: string | null | undefined }[]): Promise<number> {
  const hits: { url: string; phrase: string }[] = []
  const misses: string[] = []
  for (const j of jobs) {
    if (!j.description) continue
    const phrase = detectRelocationMention(j.description)
    if (phrase) hits.push({ url: j.url, phrase: phrase.slice(0, 120) })
    else misses.push(j.url)
  }
  try {
    if (hits.length) {
      await prisma.$executeRaw`
        INSERT INTO "JobRelocationTag" ("postingId", "tag", "source", "phrase")
        SELECT e.id, 'assistance_mentioned', 'detected', h.phrase
        FROM unnest(${hits.map((h) => h.url)}::text[], ${hits.map((h) => h.phrase)}::text[]) AS h(url, phrase)
        JOIN "ExclusiveJobPosting" e ON e.url = h.url
        ON CONFLICT ("postingId", "tag") DO UPDATE SET "phrase" = EXCLUDED."phrase"`
    }
    if (misses.length) {
      await prisma.$executeRaw`
        DELETE FROM "JobRelocationTag" t USING "ExclusiveJobPosting" e
        WHERE e.url = ANY(${misses}::text[]) AND t."postingId" = e.id AND t.tag = 'assistance_mentioned'`
    }
    return hits.length
  } catch (e) {
    return quiet(0)(e)
  }
}

/** Live job ids that count for "Open to relocators": tagged jobs, and the live jobs of employers that pledged. Held 10 minutes, shared by every instance. */
const relocatorIds = new Map<string, { at: number; ids: Promise<string[]> }>()
const RELOCATOR_TAG = 'open-to-relocator-ids'

/** A tag or pledge just changed: read the ids again on the next call, here and on every other instance. */
async function forgetRelocatorIds(): Promise<void> {
  relocatorIds.clear()
  try {
    const { revalidateTag } = await import('next/cache')
    revalidateTag(RELOCATOR_TAG, { expire: 0 })
  } catch {
    // Not in a request (a script): the shared entry expires on its own within ten minutes.
  }
}

export function openToRelocatorIds(): Promise<string[]> {
  const hit = relocatorIds.get('all')
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.ids
  const ids = sharedLoad('open-to-relocator-ids-v1', 10 * 60, async () => {
    const [tagged, pledges] = await Promise.all([
      prisma.jobRelocationTag.findMany({ orderBy: { createdAt: 'desc' }, take: 5000, select: { postingId: true } }).catch(quiet([] as { postingId: string }[])),
      prisma.employerRelocationPledge.findMany({ where: { pledgedAt: { not: null }, withdrawnAt: null, companyId: { not: null } }, take: 200, select: { companyId: true } }).catch(quiet([] as { companyId: string | null }[])),
    ])
    const companyIds = [...new Set(pledges.map((p) => p.companyId!).filter(Boolean))]
    const pledgedJobs = companyIds.length
      ? await prisma.exclusiveJobPosting.findMany({
          where: { companyId: { in: companyIds }, status: 'approved', archivedAt: null, institutionScopeId: null },
          orderBy: { createdAt: 'desc' },
          take: 5000,
          select: { id: true },
        }).catch(quiet([] as { id: string }[]))
      : []
    return [...new Set([...tagged.map((t) => t.postingId), ...pledgedJobs.map((p) => p.id)])]
  }, { reviveDates: false, tags: [RELOCATOR_TAG] })
  relocatorIds.set('all', { at: Date.now(), ids })
  return ids
}

/** A job page's relocation line: its tags and its employer's pledge. One small read each; empty on any failure. */
export async function jobRelocation(job: { id: string; companyId: string | null }): Promise<{ tags: JobTagRow[]; pledge: { areaLabel: string } | null }> {
  const [tags, pledge] = await Promise.all([
    tagsForPostings([job.id]).then((m) => m.get(job.id) ?? []),
    job.companyId
      ? prisma.employerRelocationPledge.findFirst({ where: { companyId: job.companyId, pledgedAt: { not: null }, withdrawnAt: null }, select: { areaLabel: true } }).catch(quiet(null))
      : Promise.resolve(null),
  ])
  return { tags, pledge }
}

// ── Pledges ──────────────────────────────────────────────────────────────

/** The area the pledge names: the organization's region label ("the Louisville area"), else its anchor city, else "the area". */
export async function areaLabelFor(institutionId: string): Promise<string> {
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { enabledFeatures: true } })
  return readLocal(inst?.enabledFeatures)?.label ?? 'the area'
}

export type PledgeRow = {
  memberCompanyId: string
  pledgedAt: Date | null
  withdrawnAt: Date | null
  invitedAt: Date | null
  recordedBy: string | null
  recordedByRole: string | null
  areaLabel: string
}

const PLEDGE_SELECT = { memberCompanyId: true, pledgedAt: true, withdrawnAt: true, invitedAt: true, recordedBy: true, recordedByRole: true, areaLabel: true } as const

export async function pledgesForOrg(institutionId: string): Promise<Map<string, PledgeRow>> {
  const rows = await prisma.employerRelocationPledge.findMany({ where: { institutionId }, take: 1000, select: PLEDGE_SELECT }).catch(quiet([] as PledgeRow[]))
  return new Map(rows.map((r) => [r.memberCompanyId, r]))
}

export async function pledgeFor(institutionId: string, memberCompanyId: string): Promise<PledgeRow | null> {
  return prisma.employerRelocationPledge.findUnique({ where: { institutionId_memberCompanyId: { institutionId, memberCompanyId } }, select: PLEDGE_SELECT }).catch(quiet(null))
}

/** Give or take back the pledge. role says whether the employer did it or staff recorded it on the employer's behalf; by is kept. */
export async function setPledge(a: { institutionId: string; memberCompanyId: string; on: boolean; by: string; role: 'employer' | 'staff' }) {
  const company = await prisma.memberCompany.findFirst({ where: { id: a.memberCompanyId, institutionId: a.institutionId }, select: { id: true, name: true } })
  if (!company) return { error: 'That company is gone. Reload the page.' }
  try {
    const now = new Date()
    const existing = await pledgeFor(a.institutionId, company.id)
    if (a.on) {
      const [areaLabel, dir] = await Promise.all([
        areaLabelFor(a.institutionId),
        prisma.company.findUnique({ where: { canonicalNameNormalized: normalizeOrgName(company.name) }, select: { id: true } }).catch(() => null),
      ])
      await prisma.employerRelocationPledge.upsert({
        where: { institutionId_memberCompanyId: { institutionId: a.institutionId, memberCompanyId: company.id } },
        create: { institutionId: a.institutionId, memberCompanyId: company.id, companyId: dir?.id ?? null, areaLabel, pledgedAt: now, recordedBy: a.by, recordedByRole: a.role },
        update: { companyId: dir?.id ?? null, areaLabel, pledgedAt: now, recordedBy: a.by, recordedByRole: a.role, withdrawnAt: null, withdrawnBy: null },
      })
    } else {
      if (!existing?.pledgedAt || existing.withdrawnAt) return { ok: true as const, companyName: company.name, changed: false }
      await prisma.employerRelocationPledge.update({ where: { institutionId_memberCompanyId: { institutionId: a.institutionId, memberCompanyId: company.id } }, data: { withdrawnAt: now, withdrawnBy: a.by } })
    }
    await forgetRelocatorIds()
    // The member employer profile (member-profile.ts) shows the same fact: keep its "considers relocating candidates" in step. Fail-soft.
    await prisma.$executeRaw`UPDATE "MemberCompanyProfile" SET "considersRelocation" = ${a.on}, "updatedAt" = now() WHERE "memberCompanyId" = ${company.id}`.catch(() => 0)
    const wasOn = !!existing?.pledgedAt && !existing.withdrawnAt
    return { ok: true as const, companyName: company.name, changed: wasOn !== a.on }
  } catch (e) {
    return { error: quiet('The pledge is not switched on yet. Try again after the next update.')(e) }
  }
}

// ── Email: who may be written to ─────────────────────────────────────────

/**
 * Whether an organization's drafted email may go to an address: never a shared mailbox (info@, hr@), never an address on the
 * suppression list, and never one Hunter called anything but deliverable (CrmPerson.emailVerifiedStatus). Two keyed reads.
 */
export async function mayEmail(email: string): Promise<{ ok: true } | { ok: false; why: string }> {
  const e = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, why: 'That email doesn’t look right. Fix it on the company row.' }
  if (isRoleAddress(e)) return { ok: false, why: `${e} is a shared mailbox. Add a person’s own email on the company row.` }
  const [suppressed, person] = await Promise.all([
    prisma.mailingSuppression.findUnique({ where: { email: e }, select: { email: true } }),
    prisma.$queryRaw<{ status: string | null }[]>`
      SELECT "emailVerifiedStatus" AS status FROM "CrmPerson" WHERE lower(email) = ${e} AND "deletedAt" IS NULL AND email IS NOT NULL LIMIT 1`.catch(() => []),
  ])
  if (suppressed) return { ok: false, why: `${e} asked not to get email, or mail to it bounced. Ask the company for another contact.` }
  const status = (person[0]?.status ?? '').toLowerCase()
  if ((NOT_DELIVERABLE as readonly string[]).includes(status)) return { ok: false, why: `We could not confirm ${e} receives mail, so we don’t send to it. Add another contact on the company row.` }
  return { ok: true }
}

type OrgSend = { institutionId: string; memberCompanyId: string; subject: string; body: string; by: string; replyTo: string | null }

async function companyContact(institutionId: string, memberCompanyId: string) {
  return prisma.memberCompany.findFirst({
    where: { id: memberCompanyId, institutionId },
    select: { id: true, name: true, contactName: true, contactEmail: true, invitedEmail: true, institution: { select: { name: true, programBrandName: true, isDemo: true } } },
  })
}

async function sendToCompany(a: OrgSend) {
  const c = await companyContact(a.institutionId, a.memberCompanyId)
  if (!c) return { error: 'That company is gone. Reload the page.' }
  const to = (c.contactEmail ?? c.invitedEmail ?? '').trim().toLowerCase()
  if (!to) return { error: `Add a contact email for ${c.name} on its company row first.` }
  const subject = a.subject.replace(/\s+/g, ' ').trim().slice(0, 200)
  const body = a.body.trim().slice(0, 6000)
  if (!subject || !body) return { error: 'Add a subject and a message.' }
  const ok = await mayEmail(to)
  if (!ok.ok) return { error: ok.why }
  const orgName = c.institution.programBrandName ?? c.institution.name
  // Demo organizations never email.
  if (c.institution.isDemo) return { ok: true as const, sent: false, to, companyName: c.name }
  const r = await sendOrgDraftEmail({ to, replyTo: a.replyTo, orgName, subject, body })
  return r.sent ? { ok: true as const, sent: true, to, companyName: c.name } : { error: 'The email didn’t send. Try again in a minute.' }
}

/** The organization's pledge invitation, as staff edited it. Marks the company invited. */
export async function sendPledgeInvite(a: OrgSend) {
  const r = await sendToCompany(a)
  if ('error' in r) return r
  const areaLabel = await areaLabelFor(a.institutionId)
  await prisma.employerRelocationPledge
    .upsert({
      where: { institutionId_memberCompanyId: { institutionId: a.institutionId, memberCompanyId: a.memberCompanyId } },
      create: { institutionId: a.institutionId, memberCompanyId: a.memberCompanyId, areaLabel, invitedAt: new Date(), invitedBy: a.by },
      update: { invitedAt: new Date(), invitedBy: a.by },
    })
    .catch(quiet(null))
  return r
}

export async function moverReportsSent(institutionId: string, month: string): Promise<Map<string, Date>> {
  const rows = await prisma.employerMoverReportSend.findMany({ where: { institutionId, month }, orderBy: { sentAt: 'desc' }, take: 1000, select: { memberCompanyId: true, sentAt: true } }).catch(quiet([] as { memberCompanyId: string; sentAt: Date }[]))
  const out = new Map<string, Date>()
  for (const r of rows) if (!out.has(r.memberCompanyId)) out.set(r.memberCompanyId, r.sentAt)
  return out
}

// ── Movers ───────────────────────────────────────────────────────────────

/**
 * Each person's plan to move: the region sign-up answer (journeyDetails.relocationIntent, src/lib/regions/relocation-intent.ts), else
 * older names read from the profile row as JSON, else "open to relocation". At most 5,000 ids a call, ~40 B a row.
 */
export async function moveIntents(candidateIds: string[]): Promise<Map<string, MoveIntent | null>> {
  const out = new Map<string, MoveIntent | null>()
  const ids = [...new Set(candidateIds)].slice(0, 5000)
  if (!ids.length) return out
  const rows = await prisma.$queryRaw<{ id: string; intent: string | null; open: boolean | null }[]>`
    select c.id, coalesce(j->'journeyDetails'->'relocationIntent'->>'intent', j->>'relocationIntent', j->>'planToMove', j->>'plansToMove') as intent, c."openToRelocation" as open
    from "CandidateProfile" c, lateral (select to_jsonb(c) as j) x
    where c.id = any(${ids}::text[])`.catch(quiet([] as { id: string; intent: string | null; open: boolean | null }[]))
  for (const r of rows) {
    const raw = r.intent === 'true' ? true : r.intent === 'false' ? false : r.intent
    out.set(r.id, readIntent(raw, !!r.open))
  }
  return out
}

/** Intent by InstitutionMember id, for rows an employer is already allowed to see (the shared-Dossier view). */
export async function moveIntentsByMember(institutionId: string, memberIds: string[]): Promise<Map<string, MoveIntent | null>> {
  if (!memberIds.length) return new Map()
  const members = await prisma.institutionMember.findMany({ where: { institutionId, id: { in: memberIds.slice(0, 5000) }, candidateId: { not: null } }, select: { id: true, candidateId: true } })
  const intents = await moveIntents(members.map((m) => m.candidateId!))
  return new Map(members.map((m) => [m.id, intents.get(m.candidateId!) ?? null]))
}

/** Whether a member plans or considers a move (for ordering their job list). */
export async function isMover(candidateId: string): Promise<boolean> {
  const i = (await moveIntents([candidateId])).get(candidateId)
  return i === 'yes' || i === 'maybe'
}

// ── The monthly mover-interest report ────────────────────────────────────

/**
 * A member employer's live and recent job ids: jobs it posted itself, jobs staff posted under its name, and crawled jobs of its company.
 * `window`: posted in [from, to) instead of the last 120 days (the quarterly member value report).
 *
 * Every branch of the OR must carry an indexed column, or Postgres scans the whole ExclusiveJobPosting table. `addedBy` has no index
 * (only a partial one for the crawler), so a bare `addedBy = 'employer:<id>'` branch turned this into a parallel sequential scan of
 * ~570k rows, 16-20 s a call (pg_stat_statements, 2026-12-23), run once per member employer in a row: the Employers › Members page
 * (OrgRelocationNetwork) hit the 300 s function limit. A job an employer posts carries the organization it went through
 * (postedThroughInstitutionId, postEmployerRole in src/lib/higher-ed/employers.ts; institutionScopeId for a job for the group only, as
 * the demo seeds it), both indexed, so the employer's branch is scoped to them. EXPLAIN: ~350,000 before, ~115 after.
 */
export function companyPostingWhere(institutionId: string, c: { name: string; employerProfileId: string | null }, dirId: string | null, window?: { from: Date; to: Date }) {
  const recent = window?.from ?? new Date(Date.now() - 120 * DAY)
  return {
    OR: [
      ...(c.employerProfileId ? [{ addedBy: `${EMPLOYER_TAG}${c.employerProfileId}`, OR: [{ postedThroughInstitutionId: institutionId }, { institutionScopeId: institutionId }] }] : []),
      { postedThroughInstitutionId: institutionId, companyName: { equals: c.name, mode: 'insensitive' as const } },
      ...(dirId ? [{ companyId: dirId }] : []),
    ],
    createdAt: { gte: recent, ...(window ? { lt: window.to } : {}) },
  }
}

export async function companyPostingIds(institutionId: string, c: { name: string; employerProfileId: string | null }, window?: { from: Date; to: Date }): Promise<string[]> {
  const dir = await prisma.company.findUnique({ where: { canonicalNameNormalized: normalizeOrgName(c.name) }, select: { id: true } }).catch(() => null)
  const rows = await prisma.exclusiveJobPosting.findMany({ where: companyPostingWhere(institutionId, c, dir?.id ?? null, window), orderBy: { createdAt: 'desc' }, take: 500, select: { id: true } })
  return rows.map((r) => r.id)
}

/**
 * For each member employer: what the organization's movers did with its jobs in the period. People are the organization's own members
 * who plan or consider a move and live outside its region (market given by the caller); their opens (JobClickEvent and My jobs clicks),
 * saves and applications to the employer's jobs. Counts only (buildMoverInterestRow withholds under 10).
 */
export async function moverInterest(
  institutionId: string,
  movers: { candidateId: string; market: string }[],
  period: { from: Date; to: Date },
  marketName: (key: string) => string,
): Promise<MoverInterestRow[]> {
  const companies = await prisma.memberCompany.findMany({ where: { institutionId }, take: 200, orderBy: { name: 'asc' }, select: { id: true, name: true, employerProfileId: true } })
  if (!companies.length) return []
  const marketOf = new Map(movers.map((m) => [m.candidateId, m.market]))
  const ids = [...marketOf.keys()]
  // No movers: every row is empty, so the employers' jobs need not be read.
  if (!ids.length) return companies.map((c) => buildMoverInterestRow(c, [], marketName))
  const postingsBy = new Map<string, string[]>()
  for (const c of companies) postingsBy.set(c.id, await companyPostingIds(institutionId, c).catch(() => []))
  const all = [...new Set([...postingsBy.values()].flat())]
  if (!ids.length || !all.length) return companies.map((c) => buildMoverInterestRow(c, [], marketName))
  const between = { gte: period.from, lt: period.to }
  const [clicks, tracked, applied] = await Promise.all([
    prisma.jobClickEvent.findMany({ where: { candidateId: { in: ids }, source: 'job_board', sourceId: { in: all }, createdAt: between }, take: 20_000, select: { candidateId: true, sourceId: true } }),
    prisma.trackedJob.findMany({
      where: { candidateId: { in: ids }, source: 'job_board', sourceId: { in: all }, OR: [{ savedAt: between }, { firstClickedAt: between }, { appliedVia: { not: null }, updatedAt: between }] },
      take: 20_000,
      select: { candidateId: true, sourceId: true, savedAt: true, firstClickedAt: true, appliedVia: true, updatedAt: true },
    }),
    prisma.nativeJobApplication.findMany({ where: { candidateId: { in: ids }, postingId: { in: all }, createdAt: between }, take: 20_000, select: { candidateId: true, postingId: true } }),
  ])
  const inP = (d: Date | null) => !!d && d >= period.from && d < period.to
  return companies.map((c) => {
    const mine = new Set(postingsBy.get(c.id) ?? [])
    const acts: MoverActivity[] = []
    const add = (candidateId: string, k: 'opened' | 'saved' | 'applied') => acts.push({ candidateId, market: marketOf.get(candidateId) ?? 'UNKNOWN', opened: k === 'opened', saved: k === 'saved', applied: k === 'applied' })
    for (const x of clicks) if (mine.has(x.sourceId)) add(x.candidateId, 'opened')
    for (const t of tracked) {
      if (!mine.has(t.sourceId)) continue
      if (inP(t.firstClickedAt)) add(t.candidateId, 'opened')
      if (inP(t.savedAt)) add(t.candidateId, 'saved')
      if (t.appliedVia && inP(t.updatedAt)) add(t.candidateId, 'applied')
    }
    for (const a of applied) if (mine.has(a.postingId)) add(a.candidateId, 'applied')
    return buildMoverInterestRow(c, acts, marketName)
  })
}

// ── The organization's feed ──────────────────────────────────────────────

/**
 * The organization's notification feed: a pledge (once per member company) or a job opened to relocators (once per job), linking
 * to Member companies where the relocation network lives. Also a PostHog event. Never throws.
 */
export async function notifyOrgRelocation(distinctId: string, e: RelocationFeedEvent): Promise<void> {
  const item = relocationFeedItem(e)
  captureServerEvent(distinctId, 'org_feed_relocation_item', { institutionId: e.institutionId, kind: e.kind, title: item.title })
  try {
    const { notifyOrg } = await import('@/lib/notifications/org-notifications')
    await notifyOrg(e.institutionId, {
      kind: 'relocation_network',
      ...item,
      href: '/employers/members',
      dedupeKey: e.kind === 'pledge' ? `relocation_pledge:${e.memberCompanyId}` : `relocation_job_tagged:${e.postingId}`,
      meta: e.kind === 'pledge' ? { memberCompanyId: e.memberCompanyId, by: e.by } : { postingId: e.postingId, tag: e.tag, by: e.by },
    })
  } catch (err) {
    console.error('[relocation-network] feed notice failed', err instanceof Error ? err.message : err)
  }
}

export const heldPledges = memoTtl(5 * 60_000, (institutionId: string) => institutionId, pledgesForOrg)
