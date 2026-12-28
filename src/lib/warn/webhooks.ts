import 'server-only'
import { request as httpsRequest } from 'node:https'
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import type { LookupFunction } from 'node:net'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { NOTICE_EXPORT_SELECT, exportRowOf } from './region-export'
import { describeRegion, noticeInRegion, type RegionArea, type WarnExportRow } from './region-export-rules'
import {
  DELIVERY_HEADER, EVENT_HEADER, MAX_ATTEMPTS, MAX_NOTICES_PER_DELIVERY, MAX_SUBSCRIPTIONS_PER_ORG, SIGNATURE_HEADER, TIMESTAMP_HEADER,
  WEBHOOK_EVENT_NEW, WEBHOOK_EVENT_TEST, isPrivateAddress, newWebhookSecret, nextAttemptAfter, signWebhook, validateWebhookUrl,
} from './webhook-rules'
import { POLLED_ORG_EVENTS, eventBody, sampleItem, storedEvents, stripPersonal, webhookEvent, type WebhookAudience, type WebhookEventKey } from './webhook-events'

// WARN webhooks: an organization registers an https address for its region; the hourly warn-webhooks job (bundle-hourly-light)
// queues the notices fetched since each webhook's cursor and POSTs them, signed, retrying a failed delivery up to 5 times
// (1h, 2h, 4h, 8h apart). Data read per run: the active webhooks (a few rows), the notices fetched since the oldest cursor in
// their states (usually 0-50 narrow rows, at most 1,000), and at most 50 due deliveries. Well under 1 MB a day.
//
// Event types (./webhook-events.ts, 2026-12-21): the same webhooks also send an organization's sign-ups, introduction requests and
// confirmed moves (read each hour from rows created since the webhook's eventsCursorAt: at most 500 narrow rows of each, ~100 B,
// and only for organizations with such a webhook), and a member employer's own webhook sends its flagged applicants (queued when
// the person flags, src/lib/get-noticed/). Same signing, retries, test and turn-off.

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
  events: WebhookEventKey[]
  active: boolean
  createdAt: Date
  deliveries: { id: string; event: string; status: string; attempts: number; lastStatusCode: number | null; lastError: string | null; createdAt: Date; deliveredAt: Date | null; nextAttemptAt: Date | null; notices: number }[]
}

/** The organization's webhooks (memberCompanyId null), or one member employer's. */
export async function listWebhooks(institutionId: string, memberCompanyId: string | null = null): Promise<WebhookView[]> {
  const audience: WebhookAudience = memberCompanyId ? 'employer' : 'org'
  const subs = await prisma.warnWebhookSubscription.findMany({
    where: { institutionId, memberCompanyId },
    orderBy: { createdAt: 'asc' },
    take: MAX_SUBSCRIPTIONS_PER_ORG * 2,
    select: {
      id: true, url: true, areas: true, events: true, active: true, createdAt: true,
      deliveries: { orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, event: true, status: true, attempts: true, lastStatusCode: true, lastError: true, createdAt: true, deliveredAt: true, nextAttemptAt: true, noticeIds: true } },
    },
  })
  return subs.map((s) => ({ ...s, areas: readAreas(s.areas), events: storedEvents(s.events, audience), deliveries: s.deliveries.map(({ noticeIds, ...d }) => ({ ...d, notices: noticeIds.length })) }))
}

export async function createWebhook(args: { institutionId: string; url: string; areas: RegionArea[]; createdBy: string; events?: WebhookEventKey[]; memberCompanyId?: string | null }): Promise<{ id: string; secret: string } | { error: string }> {
  const check = validateWebhookUrl(args.url)
  if (!check.ok) return { error: check.error }
  const memberCompanyId = args.memberCompanyId ?? null
  const events = args.events?.length ? args.events : storedEvents(null, memberCompanyId ? 'employer' : 'org')
  const count = await prisma.warnWebhookSubscription.count({ where: { institutionId: args.institutionId, memberCompanyId } })
  if (count >= MAX_SUBSCRIPTIONS_PER_ORG) return { error: `You have ${count} webhooks, the most you can have. Delete one first.` }
  const secret = newWebhookSecret()
  const sub = await prisma.warnWebhookSubscription.create({
    data: { institutionId: args.institutionId, memberCompanyId, events, url: check.url.toString(), secret, areas: args.areas as unknown as object, createdBy: args.createdBy },
    select: { id: true },
  })
  return { id: sub.id, secret }
}

export async function setWebhookActive(institutionId: string, id: string, active: boolean, memberCompanyId: string | null = null): Promise<boolean> {
  // Switched back on: start from now, not from every notice filed while it was off.
  const now = new Date()
  return (await prisma.warnWebhookSubscription.updateMany({ where: { id, institutionId, memberCompanyId }, data: active ? { active, cursorAt: now, eventsCursorAt: now } : { active } })).count > 0
}

export async function deleteWebhook(institutionId: string, id: string, memberCompanyId: string | null = null): Promise<boolean> {
  return (await prisma.warnWebhookSubscription.deleteMany({ where: { id, institutionId, memberCompanyId } })).count > 0
}

/** A test POST now, with up to three recent notices from the region (or none), logged like any delivery but not retried. */
// Other event types in the test carry a made-up item each (sampleItem), marked "sample": true.
export async function sendTestWebhook(institutionId: string, id: string, memberCompanyId: string | null = null): Promise<{ ok: boolean; status: number | null; error: string | null } | null> {
  const sub = await prisma.warnWebhookSubscription.findFirst({ where: { id, institutionId, memberCompanyId }, select: { id: true, url: true, secret: true, areas: true, events: true } })
  if (!sub) return null
  const events = storedEvents(sub.events, memberCompanyId ? 'employer' : 'org')
  const areas = readAreas(sub.areas)
  const recent = areas.length && events.includes('layoff')
    ? await prisma.warnNotice.findMany({ where: { state: { in: areas.map((a) => a.state) }, dismissedAt: null }, orderBy: { fetchedAt: 'desc' }, take: 40, select: NOTICE_EXPORT_SELECT })
    : []
  const notices = recent.filter((n) => noticeInRegion(n, areas)).slice(0, 3).map(exportRowOf)
  const samples = Object.fromEntries(events.filter((e) => e !== 'layoff').map((e) => [webhookEvent(e)!.header, [sampleItem(e)]]))
  const base = JSON.parse(bodyFor(WEBHOOK_EVENT_TEST, sub.id, areas, notices)) as Record<string, unknown>
  const body = JSON.stringify({ ...base, events: events.map((e) => webhookEvent(e)!.header), ...(Object.keys(samples).length ? { samples } : {}) })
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
  const subs = await prisma.warnWebhookSubscription.findMany({ where: { active: true, memberCompanyId: null, events: { has: 'layoff' } }, select: { id: true, areas: true, cursorAt: true }, take: 500 })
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

/** A member employer's webhooks get the flag within the hour: one delivery per active webhook that sends applicant_flagged. */
export async function queueApplicantFlagged(memberCompanyId: string, item: { flagId: string; name: string; jobTitle: string; jobId: string; appliedAt: string; dossierUrl: string | null }): Promise<number> {
  const subs = await prisma.warnWebhookSubscription.findMany({ where: { memberCompanyId, active: true, events: { has: 'applicant_flagged' } }, select: { id: true }, take: MAX_SUBSCRIPTIONS_PER_ORG })
  for (const s of subs) {
    await prisma.warnWebhookDelivery.create({ data: { subscriptionId: s.id, event: webhookEvent('applicant_flagged')!.header, noticeIds: [item.flagId], body: eventBody('applicant_flagged', s.id, [item]) } })
  }
  return subs.length
}

const ORG_EVENT_READ_CAP = 500

type OrgItem = { id: string; institutionId: string; at: Date; item: Record<string, unknown> }

/** New rows for the polled organization events, for these organizations, since `since`. Narrow columns only, no names. */
async function readOrgEvents(key: WebhookEventKey, orgIds: string[], since: Date): Promise<OrgItem[]> {
  if (key === 'member_signed_up') {
    const rows = await prisma.institutionMember.findMany({
      where: { institutionId: { in: orgIds }, claimedAt: { gt: since }, isSampleData: false },
      orderBy: { claimedAt: 'asc' },
      take: ORG_EVENT_READ_CAP,
      select: { id: true, institutionId: true, claimedAt: true },
    })
    return rows.map((r) => ({ id: r.id, institutionId: r.institutionId, at: r.claimedAt!, item: { memberId: r.id, joinedAt: r.claimedAt!.toISOString() } }))
  }
  if (key === 'intro_requested') {
    const rows = await prisma.dossierIntroRequest.findMany({
      where: { institutionId: { in: orgIds }, requestedAt: { gt: since }, isSampleData: false },
      orderBy: { requestedAt: 'asc' },
      take: ORG_EVENT_READ_CAP,
      select: { id: true, institutionId: true, memberId: true, requestedAt: true, status: true, employerProfile: { select: { companyName: true } } },
    })
    return rows.map((r) => ({ id: r.id, institutionId: r.institutionId, at: r.requestedAt, item: { requestId: r.id, employer: r.employerProfile.companyName, memberId: r.memberId, requestedAt: r.requestedAt.toISOString(), status: r.status } }))
  }
  if (key === 'move_confirmed') {
    // MoverCheckIn (prisma/manual/2026-12-21_mover_checkin.sql): a move the person confirmed at an address in the region.
    const rows = await prisma.$queryRaw<{ id: string; institutionId: string; memberId: string; newCounty: string | null; newState: string | null; answeredAt: Date }[]>`
      SELECT "id", "institutionId", "memberId", "newCounty", "newState", "answeredAt" FROM "MoverCheckIn"
      WHERE "institutionId" IN (${Prisma.join(orgIds)}) AND "answeredAt" > ${since} AND "moved" = 'yes' AND "addressInRegion" = true AND "isSampleData" = false
      ORDER BY "answeredAt" ASC LIMIT ${ORG_EVENT_READ_CAP}`
    return rows.map((r) => ({ id: r.id, institutionId: r.institutionId, at: r.answeredAt, item: { checkInId: r.id, memberId: r.memberId, county: r.newCounty, state: r.newState, answeredAt: r.answeredAt.toISOString() } }))
  }
  return []
}

/** Queues the organization events (sign-ups, intro requests, confirmed moves) created since each webhook's events cursor. */
export async function queueOrgEvents(now = new Date()): Promise<{ webhooks: number; read: number; queued: number }> {
  const subs = await prisma.warnWebhookSubscription.findMany({
    where: { active: true, memberCompanyId: null, events: { hasSome: POLLED_ORG_EVENTS } },
    select: { id: true, institutionId: true, events: true, eventsCursorAt: true },
    take: 500,
  })
  if (!subs.length) return { webhooks: 0, read: 0, queued: 0 }
  const since = new Date(Math.min(...subs.map((s) => s.eventsCursorAt.getTime())))
  const orgIds = [...new Set(subs.map((s) => s.institutionId))]
  const wanted = POLLED_ORG_EVENTS.filter((k) => subs.some((s) => s.events.includes(k)))
  const read = new Map<WebhookEventKey, OrgItem[]>()
  // A capped read means more rows wait: the cursor moves only to the last row read, so the next hour picks up the rest.
  let upTo = now
  for (const k of wanted) {
    const rows = await readOrgEvents(k, orgIds, since).catch((e) => {
      console.error('[webhooks] org event read failed', k, e)
      return [] as OrgItem[]
    })
    read.set(k, rows)
    if (rows.length >= ORG_EVENT_READ_CAP) upTo = new Date(Math.min(upTo.getTime(), rows[rows.length - 1].at.getTime()))
  }
  let queued = 0
  for (const s of subs) {
    const batches = wanted
      .filter((k) => s.events.includes(k))
      .map((k) => ({ k, rows: (read.get(k) ?? []).filter((r) => r.institutionId === s.institutionId && r.at > s.eventsCursorAt && r.at <= upTo) }))
      .filter((b) => b.rows.length)
    const made = await prisma.$transaction(async (tx) => {
      const moved = await tx.warnWebhookSubscription.updateMany({ where: { id: s.id, eventsCursorAt: s.eventsCursorAt }, data: { eventsCursorAt: upTo } })
      if (!moved.count) return 0
      let n = 0
      for (const b of batches) {
        for (let i = 0; i < b.rows.length; i += MAX_NOTICES_PER_DELIVERY) {
          const chunk = b.rows.slice(i, i + MAX_NOTICES_PER_DELIVERY)
          await tx.warnWebhookDelivery.create({ data: { subscriptionId: s.id, event: webhookEvent(b.k)!.header, noticeIds: chunk.map((r) => r.id), body: eventBody(b.k, s.id, chunk.map((r) => stripPersonal(r.item))) } })
          n++
        }
      }
      return n
    })
    queued += made
  }
  return { webhooks: subs.length, read: [...read.values()].reduce((n, r) => n + r.length, 0), queued }
}

/** The hourly job: queue what is new, then send what is due. */
export async function runWarnWebhooks(budgetMs = 120_000) {
  const queued = await queueNewNotices()
  const events = await queueOrgEvents().catch((e) => {
    console.error('[webhooks] org events failed', e)
    return { webhooks: 0, read: 0, queued: 0 }
  })
  const sent = await deliverDue(budgetMs)
  return { ...queued, orgEvents: events, ...sent, maxAttempts: MAX_ATTEMPTS }
}
