import 'server-only'
import { createHash } from 'node:crypto'
import { createResend } from '@/lib/email/resend-client'
import { allowRequest, DAY_MS } from '@/lib/security/rate-limit'
import { prisma } from '@/lib/prisma'
import { waitsForDeploy } from './pending-deploy'

/** Same inbox as new help requests. Override with HELP_FORWARD_TO. */
const ADMIN_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const FROM = 'NextChapter <support@launchyournextchapter.com>'
const MAIN_HOSTS = ['launchyournextchapter.com', 'www.launchyournextchapter.com', 'admin.launchyournextchapter.com']

// Mockups under /dev-preview render only in local development and are a 404 in production on purpose
// (src/app/dev-preview/layout.tsx), so opening one on the live site is not a broken link.
export const DEV_ONLY = /^\/dev-preview(\/|$)/

// Scanners hit these constantly; they are not a broken link on our site.
export const PROBE = /(\.(php|asp|aspx|jsp|env|git|sql|bak|zip|ini|xml)(\/|$))|wp-|xmlrpc|phpmyadmin|cgi-bin|\.well-known|\/\./i

/**
 * A page that a merge adds is a 404 from the old deploy until the new one is live, a few minutes later. The alert waits
 * this long and looks again, so only a page that is still missing after the deploy reaches the inbox.
 */
export const RECHECK_AFTER_MS = 4 * 60_000

async function stillMissing(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    return res.status === 404
  } catch {
    // A failed or timed-out recheck proves nothing about the page, so it must not email.
    return false
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function cleanPath(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null
  const p = raw.split('?')[0].slice(0, 200)
  return /^\/[\w\-./%~@+]*$/.test(p) ? p : null
}

/**
 * Emails the owner that a visitor hit a missing page. One email per address per day, and at most 20 a day
 * in total, so a crawler cannot fill the inbox. Returns whether an email was sent.
 * A page that is no longer a 404 after `recheckAfterMs` (a deploy finished meanwhile) is not reported.
 */
export async function alertNotFound(input: { path: unknown; host: unknown; referrer: unknown }, recheckAfterMs = RECHECK_AFTER_MS): Promise<boolean> {
  const path = cleanPath(input.path)
  const host = typeof input.host === 'string' ? input.host.toLowerCase() : ''
  if (!path || !MAIN_HOSTS.includes(host) || PROBE.test(path) || DEV_ONLY.test(path)) return false
  if (!process.env.RESEND_API_KEY) return false

  const key = createHash('sha256').update(`${host}${path}`).digest('hex').slice(0, 32)
  if (!(await allowRequest({ bucket: 'not-found-alert', key, limit: 1, windowMs: DAY_MS }))) return false
  if (!(await allowRequest({ bucket: 'not-found-alert-all', key: 'all', limit: 20, windowMs: DAY_MS }))) return false

  let from = ''
  try {
    if (typeof input.referrer === 'string' && input.referrer) {
      const r = new URL(input.referrer)
      from = r.origin + r.pathname
    }
  } catch {
    // Not a URL.
  }
  const url = `https://${host}${path}`
  if (recheckAfterMs > 0) {
    await new Promise((r) => setTimeout(r, recheckAfterMs))
    if (!(await stillMissing(url))) return false
    // A page merged but not yet in the twice-daily batch deploy: hold the alert until after the deploy (releaseHeldAlerts).
    const reason = await waitsForDeploy(path)
    if (reason) {
      const deploySha = process.env.VERCEL_GIT_COMMIT_SHA ?? ''
      const row = { host, path, referrer: from || null, deploySha, reason }
      await prisma.notFoundAlertHold.upsert({ where: { key }, create: { key, ...row }, update: row }).catch((e) => console.error('404 alert hold failed:', e))
      return false
    }
  }
  return sendAlert(url, from)
}

async function sendAlert(url: string, from: string, note = ''): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false
  const host = new URL(url).host
  const path = new URL(url).pathname
  try {
    const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({
      from: FROM,
      to: ADMIN_TO,
      subject: `404: ${host}${path}`,
      html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;color:#0f1b2b;line-height:1.5"><p style="margin:0 0 12px;font-size:17px;font-weight:600">A visitor hit a page that doesn’t exist</p><p style="margin:0 0 4px">Address: ${esc(url)}</p><p style="margin:0 0 4px;color:#55606e">Came from: ${from ? esc(from) : 'typed or bookmarked'}</p>${note ? `<p style="margin:12px 0 0;color:#55606e;font-size:13px">${esc(note)}</p>` : ''}<p style="margin:12px 0 0;color:#55606e;font-size:13px">You get one email per address per day, at most 20 a day.</p></div>`,
      text: `A visitor hit a page that doesn’t exist\n\nAddress: ${url}\nCame from: ${from || 'typed or bookmarked'}${note ? `\n\n${note}` : ''}`,
    })
    if (error) { console.error('404 alert failed:', error); return false }
    return true
  } catch (e) {
    console.error('404 alert failed:', e)
    return false
  }
}

/** Held this long without a new deploy (the batch failed or was skipped), an alert goes out anyway. */
export const HOLD_MAX_MS = 30 * 60 * 60_000

/**
 * Hourly (not-found-held job): each alert held for a deploy is checked again once a newer deployment is live (or after
 * HOLD_MAX_MS), and emailed only if the page is still missing. Reads at most 50 rows of a table that is normally empty.
 */
export async function releaseHeldAlerts(now = Date.now()): Promise<{ held: number; released: number; emailed: number }> {
  const live = process.env.VERCEL_GIT_COMMIT_SHA ?? ''
  const rows = await prisma.notFoundAlertHold.findMany({ orderBy: { heldAt: 'asc' }, take: 50 })
  let released = 0
  let emailed = 0
  for (const r of rows) {
    const deployed = live !== '' && live !== r.deploySha
    if (!deployed && now - r.heldAt.getTime() < HOLD_MAX_MS) continue
    const url = `https://${r.host}${r.path}`
    if (await stillMissing(url)) {
      const when = r.heldAt.toISOString().slice(0, 16).replace('T', ' ')
      const note = deployed
        ? `First seen ${when} UTC, while main had an undeployed change (${r.reason}). Still missing after the deploy.`
        : `First seen ${when} UTC, while main had an undeployed change (${r.reason}). No deploy came within 30 hours.`
      if (await sendAlert(url, r.referrer ?? '', note)) emailed++
    }
    await prisma.notFoundAlertHold.delete({ where: { key: r.key } }).catch(() => undefined)
    released++
  }
  return { held: rows.length - released, released, emailed }
}
