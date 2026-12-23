import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { defaultPriority, ORG_FEED_POLL_MAX, type OrgFeedItem, type OrgNotificationKind, type OrgNotificationPriority } from './org-feed-kinds'

// An organization's "What's happening" feed and the portal bell (OrgNotification, prisma/manual/2026-12-21_org_notification.sql).
// Anything that happens for an organization calls notifyOrg() where it happens; the same dedupeKey never lands twice.
// Read and dismissed state is shared by the organization's staff (v1): one person marking an item read marks it for everyone.
//
// Fail-soft: until the SQL is applied the table is missing; every read here returns an empty feed and every write is a no-op,
// so a deploy before the SQL does not break a page or the action that wrote.
//
// Data use: a poll is one indexed read (institutionId, createdAt desc) of rows newer than the cursor, at most 20 narrow rows
// (~300 B each); almost every poll returns none (~200 B of protocol). See the PR for the GB a day.

export interface OrgNotificationInput {
  kind: OrgNotificationKind
  title: string
  /** The one-line why. */
  body?: string
  /** A path inside the org's portal, starting with one slash ("/employers/layoffs"); the portal base is added when it is shown. */
  href: string
  /** One event, one key (for example `layoff:<noticeId>`), so reruns and retries do not repeat it. */
  dedupeKey: string
  /** Defaults by kind (org-feed-kinds.ts): 'action' for things staff must do. */
  priority?: OrgNotificationPriority
  meta?: Record<string, unknown>
  /** Backdate (the demo backfill); defaults to now. */
  createdAt?: Date
}

export const isSafeOrgHref = (href: string) => href.startsWith('/') && !href.startsWith('//') && !/[\s\\]/.test(href)

/** The table is not there yet (P2021) or a column is missing (P2022): the SQL has not been applied. */
export function isMissingTable(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError) return e.code === 'P2021' || e.code === 'P2022' || (e.code === 'P2010' && /does not exist/i.test(e.message))
  return e instanceof Error && /relation .*OrgNotification|OrgFeedCounter.* does not exist/i.test(e.message)
}

/** Adds a notification unless one with the same key exists for the organization. True when a new one was written. Never throws. */
export async function notifyOrg(institutionId: string, n: OrgNotificationInput): Promise<boolean> {
  if (!institutionId || !isSafeOrgHref(n.href) || !n.dedupeKey) return false
  try {
    const res = await prisma.orgNotification.createMany({
      data: [{
        institutionId,
        kind: n.kind.slice(0, 40),
        title: n.title.slice(0, 160),
        body: (n.body ?? '').slice(0, 300),
        href: n.href.slice(0, 300),
        dedupeKey: n.dedupeKey.slice(0, 160),
        priority: n.priority ?? defaultPriority(n.kind),
        ...(n.meta ? { meta: n.meta as Prisma.InputJsonValue } : {}),
        ...(n.createdAt ? { createdAt: n.createdAt } : {}),
      }],
      skipDuplicates: true,
    })
    if (res.count > 0) captureServerEvent(`org:${institutionId}`, 'org_notification_created', { institutionId, kind: n.kind, priority: n.priority ?? defaultPriority(n.kind) })
    return res.count > 0
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] notifyOrg failed', n.kind, e instanceof Error ? e.message : e)
    return false
  }
}

const ITEM_SELECT = { id: true, kind: true, title: true, body: true, href: true, priority: true, createdAt: true, readAt: true, meta: true } as const
type Row = { id: string; kind: string; title: string; body: string; href: string; priority: string; createdAt: Date; readAt: Date | null; meta: Prisma.JsonValue }

const isSample = (meta: Prisma.JsonValue) => !!meta && typeof meta === 'object' && !Array.isArray(meta) && (meta as { sample?: unknown }).sample === true

/** A row as the client gets it, with the portal base put in front of its path. */
export function toFeedItem(r: Row, base: string): OrgFeedItem {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    href: `${base}${r.href}`,
    priority: r.priority === 'action' ? 'action' : 'normal',
    createdAt: r.createdAt.toISOString(),
    unread: r.readAt === null,
    sample: isSample(r.meta),
  }
}

export interface OrgFeedPage {
  items: OrgFeedItem[]
  /** Unread, not dismissed; capped at 99 (the bell shows "99+"). */
  unread: number
  /** False when the table is missing (the SQL has not been applied yet). */
  available: boolean
}

const UNREAD_CAP = 99

/** The newest items (not dismissed), and the unread count. Two indexed reads. */
export async function listOrgFeed(institutionId: string, base: string, opts: { take?: number } = {}): Promise<OrgFeedPage> {
  try {
    const [rows, unread] = await Promise.all([
      prisma.orgNotification.findMany({ where: { institutionId, dismissedAt: null }, orderBy: { createdAt: 'desc' }, take: Math.min(opts.take ?? 10, 200), select: ITEM_SELECT }),
      unreadCount(institutionId),
    ])
    return { items: rows.map((r) => toFeedItem(r, base)), unread, available: true }
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] listOrgFeed failed', e instanceof Error ? e.message : e)
    return { items: [], unread: 0, available: false }
  }
}

/**
 * Talent Hub Home's "This week" block: the newest few items, no unread count. One indexed read of at most `take` (≤ 8) narrow rows,
 * ~300 B each, per Home view. Empty when the table is not there.
 */
export async function latestOrgFeed(institutionId: string, base: string, take = 5): Promise<OrgFeedItem[]> {
  try {
    const rows = await prisma.orgNotification.findMany({ where: { institutionId, dismissedAt: null }, orderBy: { createdAt: 'desc' }, take: Math.min(take, 8), select: ITEM_SELECT })
    return rows.map((r) => toFeedItem(r, base))
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] latestOrgFeed failed', e instanceof Error ? e.message : e)
    return []
  }
}

async function unreadCount(institutionId: string): Promise<number> {
  // Counting stops at the cap, so an organization with thousands of old unread items still reads at most 100 index entries.
  const r = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM (
      SELECT 1 FROM "OrgNotification" WHERE "institutionId" = ${institutionId} AND "readAt" IS NULL AND "dismissedAt" IS NULL LIMIT ${UNREAD_CAP + 1}
    ) t`
  return Math.min(r[0]?.n ?? 0, UNREAD_CAP + 1)
}

/**
 * The poll: items created after the cursor, oldest first, at most 20. One indexed read; usually returns nothing.
 * `after` is the newest createdAt the client holds.
 */
export async function orgFeedSince(institutionId: string, base: string, after: Date): Promise<{ items: OrgFeedItem[]; available: boolean }> {
  try {
    const rows = await prisma.orgNotification.findMany({
      where: { institutionId, createdAt: { gt: after }, dismissedAt: null },
      orderBy: { createdAt: 'asc' },
      take: ORG_FEED_POLL_MAX,
      select: ITEM_SELECT,
    })
    return { items: rows.map((r) => toFeedItem(r, base)), available: true }
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] orgFeedSince failed', e instanceof Error ? e.message : e)
    return { items: [], available: false }
  }
}

/** Reads a client's cursor: an ISO time, not in the future and not older than 30 days (older means "start over"). */
export function parseCursor(raw: string | null | undefined, now = new Date()): Date | null {
  if (!raw || raw.length > 40) return null
  const d = new Date(raw)
  if (isNaN(d.getTime())) return null
  if (d.getTime() > now.getTime() + 60_000) return now
  if (now.getTime() - d.getTime() > 30 * 86_400_000) return null
  return d
}

export async function markOrgNotificationsRead(institutionId: string, ids?: string[]): Promise<number> {
  try {
    const r = await prisma.orgNotification.updateMany({ where: { institutionId, readAt: null, ...(ids ? { id: { in: ids.slice(0, 200) } } : {}) }, data: { readAt: new Date() } })
    return r.count
  } catch (e) {
    if (!isMissingTable(e)) throw e
    return 0
  }
}

export async function dismissOrgNotification(institutionId: string, id: string): Promise<boolean> {
  try {
    const now = new Date()
    const r = await prisma.orgNotification.updateMany({ where: { id, institutionId, dismissedAt: null }, data: { dismissedAt: now, readAt: now } })
    return r.count > 0
  } catch (e) {
    if (!isMissingTable(e)) throw e
    return false
  }
}

/**
 * The items created since a time, newest first, for the Monday org email (another build). Dismissed items are left out.
 * At most `limit` (default 50) narrow rows.
 */
export async function recentOrgNotifications(institutionId: string, since: Date, limit = 50): Promise<{ id: string; kind: string; title: string; body: string; href: string; priority: string; createdAt: Date; sample: boolean }[]> {
  try {
    const rows = await prisma.orgNotification.findMany({
      where: { institutionId, createdAt: { gte: since }, dismissedAt: null },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 200),
      select: ITEM_SELECT,
    })
    return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, href: r.href, priority: r.priority, createdAt: r.createdAt, sample: isSample(r.meta) }))
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] recentOrgNotifications failed', e instanceof Error ? e.message : e)
    return []
  }
}

/** Adds `by` to a counter and returns the new value (one upsert, one row back). Null when the table is missing. */
export async function bumpOrgCounter(institutionId: string, key: string, by = 1): Promise<number | null> {
  try {
    const r = await prisma.$queryRaw<{ n: number }[]>`
      INSERT INTO "OrgFeedCounter" ("institutionId", "key", "n", "updatedAt") VALUES (${institutionId}, ${key.slice(0, 120)}, ${by}, NOW())
      ON CONFLICT ("institutionId", "key") DO UPDATE SET "n" = "OrgFeedCounter"."n" + ${by}, "updatedAt" = NOW()
      RETURNING "n"`
    return r[0]?.n ?? null
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] bumpOrgCounter failed', e instanceof Error ? e.message : e)
    return null
  }
}

/** Sets a counter and returns the value it had before (null when there was none or the table is missing). */
export async function swapOrgCounter(institutionId: string, key: string, n: number): Promise<{ previous: number | null; previousAt: Date | null } | null> {
  try {
    const before = await prisma.orgFeedCounter.findUnique({ where: { institutionId_key: { institutionId, key } }, select: { n: true, updatedAt: true } })
    await prisma.orgFeedCounter.upsert({ where: { institutionId_key: { institutionId, key } }, create: { institutionId, key, n }, update: { n } })
    return { previous: before?.n ?? null, previousAt: before?.updatedAt ?? null }
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] swapOrgCounter failed', e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * When each campaign link went live: the first counted visit (OrgFeedCounter.createdAt of campaign:<key>:visits, set once by the
 * insert that counts the first visit, so no extra write). At most 60 narrow rows (~100 B) per Campaign report view.
 */
export async function campaignLiveSince(institutionId: string): Promise<Map<string, Date>> {
  const out = new Map<string, Date>()
  try {
    const rows = await prisma.orgFeedCounter.findMany({ where: { institutionId, key: { startsWith: 'campaign:', endsWith: ':visits' } }, select: { key: true, createdAt: true }, take: 60 })
    for (const r of rows) {
      const m = /^campaign:(.+):visits$/.exec(r.key)
      if (m) out.set(m[1], r.createdAt)
    }
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] campaignLiveSince failed', e instanceof Error ? e.message : e)
  }
  return out
}

/**
 * The feed's campaign milestone counters (campaign:<key>:visits|signups) by link key, at most 60 rows. On a demo these hold the
 * sample counts its feed shows (scripts/org-feed/demo-backfill.sql), so the Campaign report and setup read the same numbers.
 */
export async function campaignCounters(institutionId: string): Promise<Map<string, { visits: number; signups: number }>> {
  const out = new Map<string, { visits: number; signups: number }>()
  try {
    const rows = await prisma.orgFeedCounter.findMany({ where: { institutionId, key: { startsWith: 'campaign:' } }, select: { key: true, n: true }, take: 60 })
    for (const r of rows) {
      const m = /^campaign:(.+):(visits|signups)$/.exec(r.key)
      if (!m) continue
      const c = out.get(m[1]) ?? { visits: 0, signups: 0 }
      if (m[2] === 'visits') c.visits = r.n
      else c.signups = r.n
      out.set(m[1], c)
    }
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] campaignCounters failed', e instanceof Error ? e.message : e)
  }
  return out
}

/** The organizations whose once-a-day feed work is done for this day (yyyymmdd). One narrow read. Null when the table is missing. */
export async function dailyDone(day: number): Promise<Set<string> | null> {
  try {
    const rows = await prisma.orgFeedCounter.findMany({ where: { key: 'feed:daily', n: day }, select: { institutionId: true }, take: 10_000 })
    return new Set(rows.map((r) => r.institutionId))
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] dailyDone failed', e instanceof Error ? e.message : e)
    return null
  }
}

/** Marks the once-a-day work done for these organizations (one statement). */
export async function markDailyDone(institutionIds: string[], day: number): Promise<void> {
  if (!institutionIds.length) return
  try {
    await prisma.$executeRaw`
      INSERT INTO "OrgFeedCounter" ("institutionId", "key", "n", "updatedAt")
      SELECT id, 'feed:daily', ${day}, NOW() FROM unnest(${institutionIds}::text[]) AS id
      ON CONFLICT ("institutionId", "key") DO UPDATE SET "n" = ${day}, "updatedAt" = NOW()`
  } catch (e) {
    if (!isMissingTable(e)) console.error('[org-notifications] markDailyDone failed', e instanceof Error ? e.message : e)
  }
}

/** Undo a dismissal (the feed's "Undo"). */
export async function restoreOrgNotification(institutionId: string, id: string): Promise<boolean> {
  try {
    const r = await prisma.orgNotification.updateMany({ where: { id, institutionId, dismissedAt: { not: null } }, data: { dismissedAt: null } })
    return r.count > 0
  } catch (e) {
    if (!isMissingTable(e)) throw e
    return false
  }
}
