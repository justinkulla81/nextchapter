import 'server-only'
import { request as httpsRequest } from 'node:https'
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import type { LookupFunction } from 'node:net'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { NOTICE_EXPORT_SELECT, exportRowOf } from './region-export'
import { describeRegion, noticeInRegion, type RegionArea, type WarnExportRow } from './region-export-rules'
import {
  DELIVERY_HEADER, EVENT_HEADER, MAX_ATTEMPTS, MAX_NOTICES_PER_DELIVERY, MAX_SUBSCRIPTIONS_PER_ORG, SIGNATURE_HEADER, TIMESTAMP_HEADER,
  WEBHOOK_EVENT_NEW, WEBHOOK_EVENT_TEST, isPrivateAddress, newWebhookSecret, nextAttemptAfter, signWebhook, validateWebhookUrl,
} from './webhook-rules'

// WARN webhooks: an organization registers an https address for its region; the hourly warn-webhooks job (bundle-hourly-light)
// queues the notices fetched since each webhook's cursor and POSTs them, signed, retrying a failed delivery up to 5 times
// (1h, 2h, 4h, 8h apart). Data read per run: the active webhooks (a few rows), the notices fetched since the oldest cursor in
// their states (usually 0-50 narrow rows, at most 1,000), and at most 50 due deliveries. Well under 1 MB a day.

const SEND_TIMEOUT_MS = 10_000
const LEASE_MS = 15 * 60_000
const NEW_NOTICE_READ_CAP = 1_000

export function readAreas(json: unknown): RegionArea[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((a) => (a && typeof a === 'object' && typeof (a as RegionArea).state === 'string' && Array.isArray((a as RegionArea).counties)
    ? [{ state: (a as RegionArea).state, counties: (a as RegionArea).counties.filter((c) => typeof c === 'string') }]
    : []))
}

function bodyFor(event: string, subscriptionId: string, areas: RegionArea[], notices: WarnExportRow[]): string {
  return JSON.stringify({ event, subscriptionId, createdAt: new Date().toISOString(), region: areas, regionLabel: describeRegion(areas), count: notices.length, notices })
}

/** A DNS lookup that refuses private and local addresses, so the address the request connects to is the one checked. */
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0)
    const list = addresses as unknown as LookupAddress[]
    if (!list.length || list.some((a) => isPrivateAddress(a.address))) {
      return callback(Object.assign(new Error(`${hostname} resolves to a private or local address`), { code: 'EPRIVATE' }), '', 0)
    }
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list)
    callback(null, list[0].address, list[0].family)
  })
}

type SendResult = { ok: boolean; status: number | null; error: string | null }

/** One signed POST. No redirects are followed; a 2xx is a delivery. */
export async function postSigned(url: string, secret: string, event: string, deliveryId: string, body: string): Promise<SendResult> {
  const check = validateWebhookUrl(url)
  if (!check.ok) return { ok: false, status: null, error: check.error }
  const ts = Math.floor(Date.now() / 1000)
  return new Promise<SendResult>((resolve) => {
    const req = httpsRequest(check.url, {
      method: 'POST',
      lookup: publicOnlyLookup,
      timeout: SEND_TIMEOUT_MS,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'User-Agent': 'NextChapter-Webhooks/1.0',
        [SIGNATURE_HEADER]: signWebhook(secret, ts, body),
        [TIMESTAMP_HEADER]: String(ts),
        [EVENT_HEADER]: event,
        [DELIVERY_HEADER]: deliveryId,
      },
    }, (res) => {
      res.resume() // the answer's body is not needed
      const status = res.statusCode ?? 0
      const ok = status >= 200 && status < 300
      resolve({ ok, status, error: ok ? null : status >= 300 && status < 400 ? `Answered ${status} (a redirect; we do not follow them)` : `Answered ${status}` })
    })
    req.on('timeout', () => req.destroy(new Error(`No answer within ${SEND_TIMEOUT_MS / 1000} seconds`)))
    req.on('error', (e) => resolve({ ok: false, status: null, error: e.message.slice(0, 300) }))
    req.end(body)
  })
}

export interface WebhookView {
  id: string
  url: string
  areas: RegionArea[]
  active: boolean
  createdAt: Date
  deliveries: { id: string; event: string; status: string; attempts: number; lastStatusCode: number | null; lastError: string | null; createdAt: Date; deliveredAt: Date | null; nextAttemptAt: Date | null; notices: number }[]
}

export async function listWebhooks(institutionId: string): Promise<WebhookView[]> {
  const subs = await prisma.warnWebhookSubscription.findMany({
    where: { institutionId },
    orderBy: { createdAt: 'asc' },
    take: MAX_SUBSCRIPTIONS_PER_ORG * 2,
    select: {
      id: true, url: true, areas: true, active: true, createdAt: true,
      deliveries: { orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, event: true, status: true, attempts: true, lastStatusCode: true, lastError: true, createdAt: true, deliveredAt: true, nextAttemptAt: true, noticeIds: true } },
    },
  })
  return subs.map((s) => ({ ...s, areas: readAreas(s.areas), deliveries: s.deliveries.map(({ noticeIds, ...d }) => ({ ...d, notices: noticeIds.length })) }))
}

export async function createWebhook(args: { institutionId: string; url: string; areas: RegionArea[]; createdBy: string }): Promise<{ id: string; secret: string } | { error: string }> {
  const check = validateWebhookUrl(args.url)
  if (!check.ok) return { error: check.error }
  const count = await prisma.warnWebhookSubscription.count({ where: { institutionId: args.institutionId } })
  if (count >= MAX_SUBSCRIPTIONS_PER_ORG) return { error: `You have ${count} webhooks, the most an organization can have. Delete one first.` }
  const secret = newWebhookSecret()
  const sub = await prisma.warnWebhookSubscription.create({
    data: { institutionId: args.institutionId, url: check.url.toString(), secret, areas: args.areas as unknown as object, createdBy: args.createdBy },
    select: { id: true },
  })
  return { id: sub.id, secret }
}

export async function setWebhookActive(institutionId: string, id: string, active: boolean): Promise<boolean> {
  // Switched back on: start from now, not from every notice filed while it was off.
  return (await prisma.warnWebhookSubscription.updateMany({ where: { id, institutionId }, data: active ? { active, cursorAt: new Date() } : { active } })).count > 0
}

export async function deleteWebhook(institutionId: string, id: string): Promise<boolean> {
  return (await prisma.warnWebhookSubscription.deleteMany({ where: { id, institutionId } })).count > 0
}

/** A test POST now, with up to three recent notices from the region (or none), logged like any delivery but not retried. */
export async function sendTestWebhook(institutionId: string, id: string): Promise<{ ok: boolean; status: number | null; error: string | null } | null> {
  const sub = await prisma.warnWebhookSubscription.findFirst({ where: { id, institutionId }, select: { id: true, url: true, secret: true, areas: true } })
  if (!sub) return null
  const areas = readAreas(sub.areas)
  const recent = areas.length
    ? await prisma.warnNotice.findMany({ where: { state: { in: areas.map((a) => a.state) }, dismissedAt: null }, orderBy: { fetchedAt: 'desc' }, take: 40, select: NOTICE_EXPORT_SELECT })
    : []
  const notices = recent.filter((n) => noticeInRegion(n, areas)).slice(0, 3).map(exportRowOf)
  const body = bodyFor(WEBHOOK_EVENT_TEST, sub.id, areas, notices)
  const d = await prisma.warnWebhookDelivery.create({ data: { subscriptionId: sub.id, event: WEBHOOK_EVENT_TEST, noticeIds: notices.map((n) => n.id), body, nextAttemptAt: null }, select: { id: true } })
  const r = await postSigned(sub.url, sub.secret, WEBHOOK_EVENT_TEST, d.id, body)
  await prisma.warnWebhookDelivery.update({
    where: { id: d.id },
    data: { attempts: 1, status: r.ok ? 'DELIVERED' : 'FAILED', lastStatusCode: r.status, lastError: r.error, deliveredAt: r.ok ? new Date() : null },
  })
  return r
}

/** Queues a delivery per webhook for the notices fetched since its cursor that are in its region. */
export async function queueNewNotices(): Promise<{ webhooks: number; read: number; queued: number }> {
  const subs = await prisma.warnWebhookSubscription.findMany({ where: { active: true }, select: { id: true, areas: true, cursorAt: true }, take: 500 })
  if (!subs.length) return { webhooks: 0, read: 0, queued: 0 }
  const withAreas = subs.map((s) => ({ ...s, areas: readAreas(s.areas) })).filter((s) => s.areas.length)
  const states = [...new Set(withAreas.flatMap((s) => s.areas.map((a) => a.state)))]
  if (!states.length) return { webhooks: subs.length, read: 0, queued: 0 }
  const since = new Date(Math.min(...withAreas.map((s) => s.cursorAt.getTime())))
  const notices = await prisma.warnNotice.findMany({
    where: { fetchedAt: { gt: since }, state: { in: states }, dismissedAt: null },
    orderBy: [{ fetchedAt: 'asc' }, { id: 'asc' }],
    take: NEW_NOTICE_READ_CAP,
    select: { ...NOTICE_EXPORT_SELECT, fetchedAt: true },
  })
  let queued = 0
  for (const s of withAreas) {
    const mine = notices.filter((n) => n.fetchedAt > s.cursorAt)
    if (!mine.length) continue
    const matched = mine.filter((n) => noticeInRegion(n, s.areas))
    const newCursor = mine[mine.length - 1].fetchedAt
    const chunks: WarnExportRow[][] = []
    const rows = matched.map(exportRowOf)
    for (let i = 0; i < rows.length; i += MAX_NOTICES_PER_DELIVERY) chunks.push(rows.slice(i, i + MAX_NOTICES_PER_DELIVERY))
    // Move the cursor and queue in one transaction; the cursor check keeps two overlapping runs from queueing twice.
    const made = await prisma.$transaction(async (tx) => {
      const moved = await tx.warnWebhookSubscription.updateMany({ where: { id: s.id, cursorAt: s.cursorAt }, data: { cursorAt: newCursor } })
      if (!moved.count) return 0
      for (const c of chunks) {
        await tx.warnWebhookDelivery.create({ data: { subscriptionId: s.id, event: WEBHOOK_EVENT_NEW, noticeIds: c.map((n) => n.id), body: bodyFor(WEBHOOK_EVENT_NEW, s.id, s.areas, c) } })
      }
      return chunks.length
    })
    queued += made
  }
  return { webhooks: subs.length, read: notices.length, queued }
}

/** Sends the deliveries that are due, oldest first, within the time budget. */
export async function deliverDue(budgetMs = 120_000): Promise<{ attempted: number; delivered: number; failed: number; retrying: number }> {
  const started = Date.now()
  const due = await prisma.warnWebhookDelivery.findMany({
    where: { status: 'PENDING', nextAttemptAt: { lte: new Date() }, subscription: { active: true } },
    orderBy: { createdAt: 'asc' },
    take: 50,
    select: { id: true, event: true, body: true, attempts: true, noticeIds: true, subscription: { select: { id: true, url: true, secret: true, institutionId: true } } },
  })
  const out = { attempted: 0, delivered: 0, failed: 0, retrying: 0 }
  for (const d of due) {
    if (Date.now() - started > budgetMs) break
    // Claim it, so an overlapping run does not send it too.
    const claimed = await prisma.warnWebhookDelivery.updateMany({ where: { id: d.id, status: 'PENDING', attempts: d.attempts }, data: { nextAttemptAt: new Date(Date.now() + LEASE_MS) } })
    if (!claimed.count) continue
    out.attempted++
    const r = await postSigned(d.subscription.url, d.subscription.secret, d.event, d.id, d.body)
    const attempts = d.attempts + 1
    const now = new Date()
    const next = r.ok ? null : nextAttemptAfter(attempts, now)
    const status = r.ok ? 'DELIVERED' : next ? 'PENDING' : 'FAILED'
    await prisma.warnWebhookDelivery.update({ where: { id: d.id }, data: { attempts, status, nextAttemptAt: next, lastStatusCode: r.status, lastError: r.error, deliveredAt: r.ok ? now : null } })
    const props = { orgId: d.subscription.institutionId, subscriptionId: d.subscription.id, deliveryId: d.id, attempts, notices: d.noticeIds.length, statusCode: r.status }
    if (r.ok) {
      out.delivered++
      captureServerEvent('cron', 'warn_webhook_delivered', props)
    } else if (status === 'FAILED') {
      out.failed++
      captureServerEvent('cron', 'warn_webhook_delivery_failed', { ...props, error: r.error })
    } else out.retrying++
  }
  return out
}

/** The hourly job: queue what is new, then send what is due. */
export async function runWarnWebhooks(budgetMs = 120_000) {
  const queued = await queueNewNotices()
  const sent = await deliverDue(budgetMs)
  return { ...queued, ...sent, maxAttempts: MAX_ATTEMPTS }
}
