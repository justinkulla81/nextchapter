// Pure rules for the WARN webhooks: which addresses we will send to, how a delivery is signed, and when a failed one is
// tried again. The sending itself is src/lib/warn/webhooks.ts.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

export const WEBHOOK_EVENT_NEW = 'warn.notices.created'
export const WEBHOOK_EVENT_TEST = 'warn.test'
export const SIGNATURE_HEADER = 'X-NextChapter-Signature'
export const TIMESTAMP_HEADER = 'X-NextChapter-Timestamp'
export const EVENT_HEADER = 'X-NextChapter-Event'
export const DELIVERY_HEADER = 'X-NextChapter-Delivery'

/** Attempts per delivery, the first included. */
export const MAX_ATTEMPTS = 5
/** Notices in one POST; more new notices than this go in several deliveries. */
export const MAX_NOTICES_PER_DELIVERY = 100
/** Webhooks per organization. */
export const MAX_SUBSCRIPTIONS_PER_ORG = 5

/** A new signing secret: shown once when the webhook is made. */
export function newWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString('base64url')}`
}

/**
 * The signature header value: "sha256=" + hex HMAC-SHA256 over "<timestamp>.<body>" with the subscription's secret. The
 * timestamp (Unix seconds) is sent in X-NextChapter-Timestamp, so a receiver can refuse an old, replayed delivery.
 */
export function signWebhook(secret: string, timestamp: number, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
}

/** For receivers and tests: whether a signature matches. */
export function verifyWebhookSignature(secret: string, timestamp: number, body: string, signature: string): boolean {
  const want = Buffer.from(signWebhook(secret, timestamp, body))
  const got = Buffer.from(signature)
  return want.length === got.length && timingSafeEqual(want, got)
}

/** When to try again after attempt `attempt` (1-based) failed; null once the attempts are used up. 1h, 2h, 4h, 8h. */
export function nextAttemptAfter(attempt: number, now: Date): Date | null {
  if (attempt >= MAX_ATTEMPTS) return null
  const hours = 2 ** (attempt - 1)
  // The hourly job picks it up: a few minutes early so the run on the hour is not missed by a few seconds.
  return new Date(now.getTime() + hours * 3_600_000 - 5 * 60_000)
}

function ipv4Private(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b, c] = p
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  )
}

/** Whether an IP address is loopback, private, link-local, reserved or otherwise not a public internet address. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) return ipv4Private(ip)
  if (v !== 6) return true
  const s = ip.toLowerCase().replace(/^\[|\]$/g, '')
  // IPv4-mapped or -translated (::ffff:10.0.0.1, 64:ff9b::10.0.0.1): judge the IPv4 address.
  const mapped = /^(?:::ffff:(?:0:)?|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(s)
  if (mapped) return ipv4Private(mapped[1])
  if (/^::ffff:/.test(s) || /^64:ff9b:/.test(s)) return true
  if (s === '::' || s === '::1') return true
  const first = parseInt(s.split(':')[0] || '0', 16)
  if ((first & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
  if ((first & 0xff00) === 0xff00) return true // multicast
  if (s.startsWith('2001:db8:') || s.startsWith('2001:0db8:')) return true // documentation
  if (first === 0) return true // other ::/16 forms (IPv4-compatible and the like)
  return false
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: string }

/**
 * The address checks that need no DNS: https only, no user name or password in it, the standard port, and a public host
 * name (not localhost, an internal name or a private IP). The sender also checks what the name resolves to, every time.
 */
export function validateWebhookUrl(raw: string): UrlCheck {
  const text = raw.trim()
  if (!text) return { ok: false, error: 'Enter the address to send to, starting with https://.' }
  if (text.length > 2000) return { ok: false, error: 'That address is too long.' }
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return { ok: false, error: 'That is not a web address. It should look like https://example.org/hooks/layoffs.' }
  }
  if (url.protocol !== 'https:') return { ok: false, error: 'The address must start with https://, so the notices are encrypted on the way.' }
  if (url.username || url.password) return { ok: false, error: 'Leave the user name and password out of the address; check the signature header instead.' }
  if (url.port && url.port !== '443') return { ok: false, error: 'Use the standard https port (443).' }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  const bare = host.replace(/^\[|\]$/g, '')
  if (isIP(bare)) {
    if (isPrivateAddress(bare)) return { ok: false, error: 'That address is private or local. Use a public address.' }
    return { ok: true, url }
  }
  if (!host.includes('.') || host === 'localhost' || /\.(localhost|local|internal|intranet|lan|home|corp|localdomain|test|invalid|example)$/.test(host)) {
    return { ok: false, error: 'That address is private or local. Use a public address.' }
  }
  return { ok: true, url }
}

/** The address as shown on the page: the host and path, never a query string (which can carry a token). */
export function displayUrl(raw: string): string {
  try {
    const u = new URL(raw)
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}${u.search ? '?…' : ''}`
  } catch {
    return raw
  }
}
