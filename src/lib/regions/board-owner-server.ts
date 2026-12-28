import 'server-only'
import { recordPostedJobApply } from './board-job-clicks-server'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { getClientIp } from '@/lib/http/client-ip'
import { allowByTarget } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { createResend, isUndeliverableAddress } from '@/lib/email/resend-client'
import { isRoleAddress } from '@/lib/email/generic-address'
import { NOT_DELIVERABLE } from '@/lib/mailing/address-check'
import { signLink } from '@/lib/email/signed-links'
import { jobAlertDailyCap, jobAlertEmailsOn } from '@/lib/leads/job-alert-config'
import { sentToday } from '@/lib/leads/job-alerts'
import BoardFilledAskEmail from '@/emails/board-filled-ask'
import RegionJobAlertEmail from '@/emails/region-job-alert'
import { markAsked, subscriberAsks, subscriberToken, type SubscriberAsk } from './apply-confirm-server'
import {
  EMPTY_CURATION,
  REGION_ALERT_KIND,
  REGION_ALERT_MAX_JOBS,
  alertDue,
  alertLabel,
  applyCuration,
  boardEmployers,
  boardMonths,
  employerKey,
  filledAskAddress,
  filledAskDue,
  isFilledAnswer,
  lastMonths,
  readCuration,
  type BoardCuration,
  type BoardJobFact,
  type FilledAnswer,
} from './board-owner'
import { REGIONS, regionBoardPath, regionBySlug, type RegionConfig } from './regions'
import { alertFilter, filterRegionJobs, industryLabel, isSavedSearch, savedSearchLabel, type RegionJob } from './region-board'

// Board owner tools, database side (the rules are board-owner.ts).
//
// Data use, all small: the board reads its owner's settings (one short JSON value of one Institution row) once a minute per instance;
// the owner tabs read the region's shared job snapshot (already cached for the board, no extra database read) plus the jobs posted
// through the board (a few dozen narrow rows by the postedThroughInstitutionId index) and their BoardJobStat rows; the job page beacon
// writes one counter row per view of a job posted through a board (and reads that job's two id columns, held ten minutes); the daily
// mail run reads at most 500 narrow posted-through rows and the confirmed region alerts (HomepageLead, a few hundred short rows),
// and each alert email checks its 8 jobs with PUBLIC_JOB_LIST_SELECT (~1 KB each). Well under 0.01 GB a day.

const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || 'https://launchyournextchapter.com'
const FROM = 'NextChapter <support@launchyournextchapter.com>'
const DAY_MS = 86_400_000

/** The region an organization owns the board of, or null. */
export const regionOwnedBy = (slug: string): RegionConfig | null => REGIONS.find((r) => r.ownerSlug === slug) ?? null

/**
 * The owner's board settings, held a minute per instance. The board's own CDN copy keeps a page up to an hour. Fails soft to none.
 * A demo organization never sets the live public board (coordinator, 2026-12-21): its choices show in its own portal tabs only, and
 * the public board stays uncurated until a real organization owns the region.
 */
export const loadOwnerCuration = memoTtl(60_000, (r: RegionConfig) => r.slug, async (region: RegionConfig): Promise<BoardCuration> => {
  if (!region.ownerSlug) return { ...EMPTY_CURATION }
  try {
    const rows = await prisma.$queryRaw<{ c: unknown }[]>`SELECT "enabledFeatures"->'boardCuration' AS c FROM "Institution" WHERE slug = ${region.ownerSlug} AND "isDemo" = false LIMIT 1`
    return readCuration({ boardCuration: rows[0]?.c ?? null })
  } catch {
    return { ...EMPTY_CURATION }
  }
})

/**
 * The region organization's member employers (MemberCompany names), as employer keys, for the board's "Member employers" filter.
 * Held ten minutes; one bounded read of names. A demo organization never marks the live board.
 */
export const loadOwnerMemberKeys = memoTtl(10 * 60_000, (r: RegionConfig) => r.slug, async (region: RegionConfig): Promise<Set<string>> => {
  if (!region.ownerSlug) return new Set()
  try {
    const rows = await prisma.memberCompany.findMany({
      where: { institution: { slug: region.ownerSlug, isDemo: false } },
      select: { name: true },
      take: 2000,
    })
    return new Set(rows.map((r) => employerKey(r.name)).filter(Boolean))
  } catch {
    return new Set()
  }
})

/** The organization's own settings, read fresh (the portal tabs). */
export async function readInstitutionCuration(institutionId: string): Promise<BoardCuration> {
  const rows = await prisma.$queryRaw<{ c: unknown }[]>`SELECT "enabledFeatures"->'boardCuration' AS c FROM "Institution" WHERE id = ${institutionId} LIMIT 1`
  return readCuration({ boardCuration: rows[0]?.c ?? null })
}

type CurationKey = keyof BoardCuration

/**
 * Writes one key of enabledFeatures.boardCuration in place (jsonb_set), so neither the organization's other settings nor the other
 * curation keys are rewritten from a stale copy.
 */
export async function setCurationKey<K extends CurationKey>(institutionId: string, key: K, value: BoardCuration[K]): Promise<void> {
  const json = JSON.stringify(value)
  await prisma.$executeRaw`
    UPDATE "Institution"
    SET "enabledFeatures" = jsonb_set(
      CASE WHEN jsonb_typeof(COALESCE("enabledFeatures", '{}'::jsonb)->'boardCuration') = 'object'
        THEN COALESCE("enabledFeatures", '{}'::jsonb)
        ELSE jsonb_set(COALESCE("enabledFeatures", '{}'::jsonb), '{boardCuration}', '{}'::jsonb, true)
      END,
      ARRAY['boardCuration', ${key}::text], ${json}::jsonb, true)
    WHERE id = ${institutionId}`
}

// ── Owner tabs ───────────────────────────────────────────────────────────────

/** The region's employers with the owner's choice on each, and the jobs a pin can pick from (the newest 200 the board shows). */
export async function loadCurationView(region: RegionConfig, institutionId: string, loadJobs: (r: RegionConfig) => Promise<RegionJob[]>) {
  const [all, curation] = await Promise.all([loadJobs(region), readInstitutionCuration(institutionId)])
  const shown = applyCuration(all.filter((j) => !j.intern), curation)
  return { curation, employers: boardEmployers(all.filter((j) => !j.intern)), shown: shown.length, total: all.filter((j) => !j.intern).length, jobs: shown.slice(0, 200) }
}

export interface BoardResultJob {
  id: string
  title: string
  company: string
  postedAt: Date
  open: boolean
  views: number | null
  applications: number
  filled: FilledAnswer | null
  viaBoard: FilledAnswer | null
  askedAt: Date | null
}

/** The owner dashboard: employers signed up and jobs posted through the board, with views, applications and filled answers. */
export async function loadBoardResults(institutionId: string, months = 12, now = new Date()) {
  const monthKeys = lastMonths(months, now)
  const since = new Date(`${monthKeys[0]}-01T00:00:00Z`)
  const [employers, jobs] = await Promise.all([
    prisma.institutionEmployer.findMany({ where: { institutionId, createdAt: { gte: since } }, select: { createdAt: true }, take: 5000 }),
    prisma.exclusiveJobPosting.findMany({
      where: { postedThroughInstitutionId: institutionId, institutionScopeId: null, status: 'approved', createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: { id: true, title: true, companyName: true, createdAt: true, archivedAt: true, closeReason: true, expiresAt: true },
    }),
  ])
  const ids = jobs.map((j) => j.id)
  // Fail-soft until prisma/manual/2026-12-21-board-job-stat.sql has run: views read "not tracked yet".
  const stats = ids.length ? await prisma.boardJobStat.findMany({ where: { postingId: { in: ids } }, select: { postingId: true, views: true, applyClicks: true, filled: true, viaBoard: true, filledAskedAt: true } }).catch(() => null) : []
  const native = ids.length
    ? await prisma.nativeJobApplication.groupBy({ by: ['postingId'], where: { postingId: { in: ids } }, _count: { _all: true } }).catch(() => [] as { postingId: string; _count: { _all: number } }[])
    : []
  const statBy = new Map((stats ?? []).map((s) => [s.postingId, s]))
  const nativeBy = new Map(native.map((n) => [n.postingId, n._count._all]))
  const rows: BoardResultJob[] = jobs.map((j) => {
    const s = statBy.get(j.id)
    return {
      id: j.id,
      title: j.title,
      company: j.companyName,
      postedAt: j.createdAt,
      open: !j.archivedAt && !j.closeReason && (!j.expiresAt || j.expiresAt > now),
      views: stats ? (s?.views ?? 0) : null,
      applications: (s?.applyClicks ?? 0) + (nativeBy.get(j.id) ?? 0),
      filled: isFilledAnswer(s?.filled) ? s!.filled as FilledAnswer : null,
      viaBoard: isFilledAnswer(s?.viaBoard) ? s!.viaBoard as FilledAnswer : null,
      askedAt: s?.filledAskedAt ?? null,
    }
  })
  const facts: BoardJobFact[] = rows.map((r) => ({ postedAt: r.postedAt, views: r.views ?? 0, applications: r.applications, filled: r.filled, viaBoard: r.viaBoard }))
  return { months: boardMonths(employers.map((e) => e.createdAt), facts, monthKeys), jobs: rows, tracking: stats !== null }
}

// ── Job page beacon ──────────────────────────────────────────────────────────

const boardOwnerOf = memoTtl(10 * 60_000, (id: string) => id, async (postingId: string): Promise<string | null> => {
  const p = await prisma.exclusiveJobPosting.findUnique({ where: { id: postingId }, select: { postedThroughInstitutionId: true, institutionScopeId: true } })
  return p && p.postedThroughInstitutionId && !p.institutionScopeId ? p.postedThroughInstitutionId : null
})

/** Counts a view or an Apply click on a job posted through a board. Other jobs are ignored. Fails soft. */
export async function recordBoardJobEvent(postingId: string, kind: 'view' | 'apply'): Promise<boolean> {
  try {
    const inst = await boardOwnerOf(postingId)
    if (!inst) return false
    // One count per network a job and kind every 12 hours, so a reload or a bot loop does not inflate the owner's figures.
    const ip = (await getClientIp()) ?? 'none'
    if (!(await allowByTarget(`board-job-${kind}`, `${ip}|${postingId}`, 1, 12 * 3_600_000))) return false
    const v = kind === 'view' ? 1 : 0
    const a = kind === 'apply' ? 1 : 0
    await prisma.$executeRaw`
      INSERT INTO "BoardJobStat" ("postingId", "institutionId", views, "applyClicks") VALUES (${postingId}, ${inst}, ${v}, ${a})
      ON CONFLICT ("postingId") DO UPDATE SET views = "BoardJobStat".views + ${v}, "applyClicks" = "BoardJobStat"."applyClicks" + ${a}, "updatedAt" = now()`
    // The same Apply click by day, title and county for the state grant report (board-job-clicks-server.ts).
    if (a) await recordPostedJobApply(inst, postingId)
    return true
  } catch {
    return false
  }
}

// ── "Filled?" answers and the follow-up email ────────────────────────────────

export const filledLink = (postingId: string, q: 'filled' | 'via', a: FilledAnswer) =>
  `${APP_URL()}/api/board-filled/${encodeURIComponent(postingId)}?q=${q}&a=${a}&sig=${signLink('board-filled', postingId, q, a)}`

/** Saves one answer. Returns the job's title and organization for the thank-you page, or null when the job is unknown. */
export async function recordFilledAnswer(postingId: string, q: 'filled' | 'via', a: FilledAnswer) {
  const p = await prisma.exclusiveJobPosting.findUnique({ where: { id: postingId }, select: { id: true, title: true, companyName: true, postedThroughInstitutionId: true } })
  if (!p?.postedThroughInstitutionId) return null
  const set = q === 'filled' ? { filled: a, ...(a !== 'yes' ? { viaBoard: null } : {}) } : { viaBoard: a }
  await prisma.boardJobStat.upsert({
    where: { postingId },
    create: { postingId, institutionId: p.postedThroughInstitutionId, ...set, answeredAt: new Date() },
    update: { ...set, answeredAt: new Date() },
  })
  const inst = await prisma.institution.findUnique({ where: { id: p.postedThroughInstitutionId }, select: { name: true, programBrandName: true } })
  return { title: p.title, company: p.companyName, orgName: inst?.programBrandName || inst?.name || 'the board', institutionId: p.postedThroughInstitutionId }
}

/** Addresses the mailing rules hold back: suppressed, or anything Hunter did not call deliverable. Reads only the addresses given. */
async function heldBack(emails: string[]): Promise<Set<string>> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))]
  if (!list.length) return new Set()
  const [supp, risky] = await Promise.all([
    prisma.mailingSuppression.findMany({ where: { email: { in: list } }, select: { email: true } }),
    prisma.crmPerson.findMany({ where: { email: { in: list }, emailVerifiedStatus: { in: [...NOT_DELIVERABLE] } }, select: { email: true }, take: list.length }),
  ])
  return new Set([...supp.map((s) => s.email.toLowerCase()), ...risky.map((r) => (r.email ?? '').toLowerCase())])
}

const EMPLOYER_TAG = 'employer:'
const ASK_PER_RUN = 25

export interface FilledRunSummary {
  enabled: boolean
  due: number
  sent: number
  noAddress: number
  failed: number
}

/**
 * The daily "Filled?" run: each job posted through a board, once, when it closes or 30 days after it was posted. Claims the job
 * (filledAskedAt) before sending and gives the claim back if the send fails, so two runs never ask twice.
 */
export async function runFilledFollowUps(now = new Date()): Promise<FilledRunSummary> {
  const enabled = jobAlertEmailsOn() && !!process.env.RESEND_API_KEY
  const summary: FilledRunSummary = { enabled, due: 0, sent: 0, noAddress: 0, failed: 0 }
  const jobs = await prisma.exclusiveJobPosting.findMany({
    where: { postedThroughInstitutionId: { not: null }, institutionScopeId: null, status: 'approved', createdAt: { gte: new Date(+now - 120 * DAY_MS) } },
    orderBy: { createdAt: 'asc' },
    take: 500,
    select: { id: true, title: true, companyName: true, createdAt: true, archivedAt: true, closeReason: true, expiresAt: true, contactEmail: true, addedBy: true, postedThroughInstitutionId: true },
  })
  if (!jobs.length) return summary
  const stats = await prisma.boardJobStat.findMany({ where: { postingId: { in: jobs.map((j) => j.id) } }, select: { postingId: true, filledAskedAt: true } }).catch(() => null)
  if (!stats) return summary // the table is not there yet
  const asked = new Map(stats.map((s) => [s.postingId, s.filledAskedAt]))
  const due = jobs.filter((j) => {
    const closedAt = j.archivedAt ?? (j.expiresAt && j.expiresAt <= now ? j.expiresAt : null) ?? (j.closeReason ? now : null)
    return filledAskDue({ createdAt: j.createdAt, closedAt, askedAt: asked.get(j.id) ?? null }, now)
  })
  summary.due = due.length
  if (!due.length) return summary

  const instIds = [...new Set(due.map((j) => j.postedThroughInstitutionId!))]
  const insts = await prisma.institution.findMany({ where: { id: { in: instIds }, isDemo: false }, select: { id: true, name: true, programBrandName: true, enabledFeatures: true } })
  const instBy = new Map(insts.map((i) => [i.id, { name: i.programBrandName || i.name, curation: readCuration(i.enabledFeatures) }]))
  const employerIds = [...new Set(due.map((j) => (j.addedBy.startsWith(EMPLOYER_TAG) ? j.addedBy.slice(EMPLOYER_TAG.length) : null)).filter((x): x is string => !!x))]
  const seats = employerIds.length ? await prisma.employerSeat.findMany({ where: { employerId: { in: employerIds }, role: 'OWNER' }, select: { employerId: true, invitedEmail: true } }) : []
  const seatBy = new Map(seats.map((s) => [s.employerId, s.invitedEmail]))
  const candidatesOf = (j: (typeof due)[number]) => [j.contactEmail, j.addedBy.startsWith(EMPLOYER_TAG) ? seatBy.get(j.addedBy.slice(EMPLOYER_TAG.length)) : null, j.addedBy.includes('@') ? j.addedBy : null]
  const held = await heldBack(due.flatMap((j) => candidatesOf(j).filter((x): x is string => !!x)))
  const blocked = (e: string) => held.has(e) || isRoleAddress(e) || isUndeliverableAddress(e)

  let budget = enabled ? Math.max(0, Math.min(ASK_PER_RUN, jobAlertDailyCap() - (await sentToday()))) : 0
  for (const j of due) {
    const inst = instBy.get(j.postedThroughInstitutionId!)
    if (!inst || !inst.curation.filledAsk) continue
    const to = filledAskAddress(candidatesOf(j), blocked)
    if (!to) {
      summary.noAddress++
      continue
    }
    if (!enabled || budget <= 0) continue
    // Claim it: a row with filledAskedAt set means asked (or being asked).
    const claimed = await prisma.$executeRaw`
      INSERT INTO "BoardJobStat" ("postingId", "institutionId", "filledAskedAt") VALUES (${j.id}, ${j.postedThroughInstitutionId}, now())
      ON CONFLICT ("postingId") DO UPDATE SET "filledAskedAt" = now(), "updatedAt" = now() WHERE "BoardJobStat"."filledAskedAt" IS NULL`
    if (!claimed) continue
    try {
      const { error } = await createResend(process.env.RESEND_API_KEY, 'employer').emails.send({
        from: FROM,
        replyTo: 'support@launchyournextchapter.com',
        to,
        subject: `Did you fill your ${j.title} job?`,
        react: BoardFilledAskEmail({
          orgName: inst.name,
          title: j.title,
          company: j.companyName,
          links: { yes: filledLink(j.id, 'filled', 'yes'), no: filledLink(j.id, 'filled', 'no'), unsure: filledLink(j.id, 'filled', 'unsure') },
        }),
      })
      if (error) throw new Error(String(error.message ?? error))
      captureServerEvent(to, 'board_filled_ask_sent', { email_kind: 'board_filled_ask', postingId: j.id, institutionId: j.postedThroughInstitutionId })
      summary.sent++
      budget--
    } catch (e) {
      console.error('board filled ask failed:', e instanceof Error ? e.message : e)
      summary.failed++
      await prisma.boardJobStat.update({ where: { postingId: j.id }, data: { filledAskedAt: null } }).catch(() => {})
    }
  }
  return summary
}

// ── Region job alerts ────────────────────────────────────────────────────────

export interface RegionAlertRunSummary {
  enabled: boolean
  alerts: number
  due: number
  withJobs: number
  sent: number
  failed: number
}

/**
 * The weekly region job alerts: each confirmed alert, at most once every seven days, with up to eight new region jobs posted since
 * its last email that pass its saved search (region-board.ts alertFilter). `loadJobs` gives the region's jobs as the board shows them
 * (loadRegionView: the owner's curation applied, relocator and member marks set). Runs daily; each alert waits its week.
 */
export async function runRegionAlerts(
  loadJobs: (r: RegionConfig) => Promise<RegionJob[]>,
  finish: (rows: RegionJob[]) => Promise<{ id: string; title: string; company: string; city: string; state: string; href: string; external: boolean }[]>,
  now = new Date(),
): Promise<RegionAlertRunSummary> {
  const enabled = jobAlertEmailsOn() && !!process.env.RESEND_API_KEY
  const leads = await prisma.homepageLead.findMany({
    where: { kind: REGION_ALERT_KIND, confirmedAt: { not: null }, unsubscribedAt: null },
    orderBy: { confirmedAt: 'asc' },
    take: 2000,
    select: { id: true, email: true, unsubscribeToken: true, searchQ: true, searchLoc: true, situation: true, confirmedAt: true, lastAlertAt: true },
  })
  const summary: RegionAlertRunSummary = { enabled, alerts: leads.length, due: 0, withJobs: 0, sent: 0, failed: 0 }
  const due = leads.filter((l) => alertDue(l.lastAlertAt, now))
  summary.due = due.length
  if (!due.length) return summary
  const suppressed = await heldBack(due.map((l) => l.email))
  // "Did you apply?" for jobs each subscriber opened from the board after arriving from an alert email (apply-confirm.ts), one read.
  const asks = enabled ? await subscriberAsks(due.map((l) => ({ id: l.id, region: l.searchLoc })), now).catch(() => new Map<string, SubscriberAsk[]>()) : new Map<string, SubscriberAsk[]>()
  let budget = enabled ? Math.max(0, jobAlertDailyCap() - (await sentToday())) : 0
  const jobsBy = new Map<string, RegionJob[]>()
  for (const l of due) {
    const region = regionBySlug(l.searchLoc)
    if (!region) continue
    if (!jobsBy.has(region.slug)) jobsBy.set(region.slug, await loadJobs(region))
    const since = +(l.lastAlertAt ?? new Date(+l.confirmedAt! - 7 * DAY_MS))
    const filter = alertFilter(region, { searchQ: l.searchQ, industry: l.situation })
    const fresh = jobsBy.get(region.slug)!.filter((j) => +new Date(j.at) > since)
    const matches = filterRegionJobs(fresh, filter, +now).slice(0, REGION_ALERT_MAX_JOBS * 2)
    if (!matches.length) continue
    summary.withJobs++
    const email = l.email.trim().toLowerCase()
    if (!enabled || budget <= 0 || suppressed.has(email) || isUndeliverableAddress(email)) continue
    const live = (await finish(matches)).slice(0, REGION_ALERT_MAX_JOBS)
    if (!live.length) continue
    const label = isSavedSearch(l.searchQ)
      ? savedSearchLabel(filter, region)
      : alertLabel({ keyword: l.searchQ, industryLabel: l.situation ? industryLabel(region, l.situation) : null })
    const unsubscribeUrl = `${APP_URL()}/api/unsubscribe/lead/${l.unsubscribeToken}`
    // Our own links carry the subscriber's signed token (nca), so an Apply click from the board can be asked about (apply-confirm.ts).
    const nca = `&nca=${encodeURIComponent(subscriberToken(l.id, now))}`
    const tag = (href: string) => (href.startsWith('/') ? `${APP_URL()}${href}?utm_source=region_alert&utm_medium=email&utm_campaign=${region.slug}${nca}` : href)
    const checks = asks.get(l.id) ?? []
    try {
      const { error } = await createResend(process.env.RESEND_API_KEY, 'candidate').emails.send({
        from: FROM,
        replyTo: 'support@launchyournextchapter.com',
        to: email,
        subject: `${live.length} new ${live.length === 1 ? 'job' : 'jobs'} in ${region.name}: ${label}`,
        react: RegionJobAlertEmail({
          regionName: region.name,
          orgName: region.orgName,
          label,
          jobs: live.map((j) => ({ title: j.title, company: j.company, location: `${j.city}, ${j.state}`, href: tag(j.href) })),
          boardUrl: `${APP_URL()}${regionBoardPath(region.slug)}?utm_source=region_alert&utm_medium=email&utm_campaign=${region.slug}${nca}`,
          unsubscribeUrl,
          applyChecks: checks.map((c) => ({ job: c.job, yesUrl: c.yesUrl, noUrl: c.noUrl })),
        }),
        headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` },
      })
      if (error) throw new Error(String(error.message ?? error))
      await prisma.homepageLead.update({ where: { id: l.id }, data: { lastAlertAt: now } })
      if (checks.length) {
        await markAsked(checks.map((c) => c.askId), now)
        captureServerEvent(email, 'apply_confirmation_asked', { who: 'subscriber', region: region.slug, count: checks.length })
      }
      captureServerEvent(email, 'alert_sent', { kind: REGION_ALERT_KIND, email_kind: 'region_job_alert', region: region.slug, jobs: live.length, industry: l.situation || null, hasKeyword: !!filter.q, savedSearch: isSavedSearch(l.searchQ) })
      summary.sent++
      budget--
    } catch (e) {
      console.error('region job alert failed:', e instanceof Error ? e.message : e)
      summary.failed++
    }
  }
  return summary
}

/** How many people get the region's alerts (confirmed, not unsubscribed), for the owner's newsletter tab. */
export async function regionAlertCount(regionSlug: string): Promise<number> {
  return prisma.homepageLead.count({ where: { kind: REGION_ALERT_KIND, searchLoc: regionSlug, confirmedAt: { not: null }, unsubscribedAt: null } }).catch(() => 0)
}
