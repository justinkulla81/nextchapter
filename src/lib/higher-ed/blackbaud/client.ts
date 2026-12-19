// Blackbaud SKY API (Raiser's Edge NXT): OAuth 2.0 authorization code flow and a small authenticated client.
//
// One NextChapter application serves every college. Its credentials live in the app environment, never the database:
//   BLACKBAUD_CLIENT_ID         the application id (developer.blackbaud.com > My applications)
//   BLACKBAUD_CLIENT_SECRET     the application secret
//   BLACKBAUD_SUBSCRIPTION_KEY  the developer subscription key (Bb-Api-Subscription-Key header on every call)
// Until all three are set the connector is off and the college screen does not offer it.
//
// Each college's Raiser's Edge environment admin must connect the application (by its id) in their environment
// before staff can authorize it; the screen says so and shows the id.

import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Blackbaud's documented address; it forwards to app.blackbaud.com/oauth/authorize.
const AUTHORIZE_URL = 'https://oauth2.sky.blackbaud.com/authorization'
const TOKEN_URL = 'https://oauth2.sky.blackbaud.com/token'
export const SKY_API = 'https://api.sky.blackbaud.com'

export function blackbaudConfigured(): boolean {
  return !!(process.env.BLACKBAUD_CLIENT_ID && process.env.BLACKBAUD_CLIENT_SECRET && process.env.BLACKBAUD_SUBSCRIPTION_KEY)
}

export const blackbaudAppId = () => process.env.BLACKBAUD_CLIENT_ID ?? null

export function redirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://launchyournextchapter.com').replace(/\/$/, '')
  return `${base}/api/auth/blackbaud/callback`
}

// ── OAuth state ─────────────────────────────────────────────────────────────
// Signed (HMAC with the client secret) and bound to the staff member who started it, so a callback link someone else
// started cannot connect their Raiser's Edge to this college. Ten minutes to finish.

type State = { slug: string; userId: string; exp: number; n: string }

function sign(body: string): string {
  return createHmac('sha256', process.env.BLACKBAUD_CLIENT_SECRET ?? '').update(body).digest('base64url')
}

export function makeState(slug: string, userId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ slug, userId, exp: now + 10 * 60_000, n: randomBytes(8).toString('hex') } satisfies State)).toString('base64url')
  return `${body}.${sign(body)}`
}

export function readState(state: string | null, now = Date.now()): State | null {
  if (!state || !process.env.BLACKBAUD_CLIENT_SECRET) return null
  const [body, mac] = state.split('.')
  if (!body || !mac) return null
  const want = Buffer.from(sign(body))
  const got = Buffer.from(mac)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as State
    return typeof s.slug === 'string' && typeof s.userId === 'string' && s.exp > now ? s : null
  } catch {
    return null
  }
}

export function authorizeUrl(state: string): string {
  const q = new URLSearchParams({ client_id: process.env.BLACKBAUD_CLIENT_ID ?? '', response_type: 'code', redirect_uri: redirectUri(), state })
  return `${AUTHORIZE_URL}?${q}`
}

// ── Tokens ──────────────────────────────────────────────────────────────────

export type TokenSet = {
  accessToken: string
  refreshToken: string
  accessExpiresAt: Date
  refreshExpiresAt: Date | null
  environmentId: string | null
  environmentName: string | null
}

export class BlackbaudAuthError extends Error {}

async function tokenRequest(form: Record<string, string>, now = Date.now()): Promise<TokenSet> {
  const basic = Buffer.from(`${process.env.BLACKBAUD_CLIENT_ID}:${process.env.BLACKBAUD_CLIENT_SECRET}`).toString('base64')
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
    cache: 'no-store',
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof json.access_token !== 'string') {
    // invalid_grant on refresh: the college disconnected the app or the refresh token ran out. Staff reconnect.
    throw new BlackbaudAuthError(String(json.error_description ?? json.error ?? `Blackbaud token request failed (${res.status})`))
  }
  const secs = (v: unknown, d: number) => (typeof v === 'number' && v > 0 ? v : d)
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : form.refresh_token ?? '',
    accessExpiresAt: new Date(now + secs(json.expires_in, 3600) * 1000),
    refreshExpiresAt: typeof json.refresh_token_expires_in === 'number' ? new Date(now + json.refresh_token_expires_in * 1000) : null,
    environmentId: typeof json.environment_id === 'string' ? json.environment_id : null,
    environmentName: typeof json.environment_name === 'string' ? json.environment_name : null,
  }
}

export const exchangeCode = (code: string) => tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() })

// Every refresh returns a new refresh token with a fresh 365-day window (the old one stops working), so the caller saves
// the pair at once. Not preserve_refresh_token: that freezes the window and the connection would die after a year.
export const refreshTokens = (refreshToken: string) => tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })

// ── API calls ───────────────────────────────────────────────────────────────

export class BlackbaudApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** One SKY API call. Waits out a 429 (Retry-After, at most three times); a 401 is an auth error the sync reports. */
export async function sky<T>(accessToken: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(path.startsWith('http') ? path : `${SKY_API}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Bb-Api-Subscription-Key': process.env.BLACKBAUD_SUBSCRIPTION_KEY ?? '',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    })
    if (res.status === 429 && attempt < 3) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 2, 30)
      await sleep(wait * 1000)
      continue
    }
    if (res.status === 401) throw new BlackbaudAuthError('Raiser’s Edge refused the connection. Reconnect it.')
    // The daily quota (resets 00:00 UTC) answers 403 with Retry-After; a plain 403 is a permission the user lacks.
    if (res.status === 403 && res.headers.get('retry-after')) throw new BlackbaudApiError('The Raiser’s Edge daily call limit is used up. The sync picks up again tomorrow.', 403)
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 300)
      throw new BlackbaudApiError(`Raiser’s Edge answered ${res.status}${text ? `: ${text}` : ''}`, res.status)
    }
    if (res.status === 204) return undefined as T
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }
}

type Page<T> = { count?: number; value?: T[]; next_link?: string }

/** Every row of a SKY API list, following next_link. Stops at maxRows so one run's work stays bounded. */
export async function skyAll<T>(accessToken: string, path: string, maxRows: number): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = []
  let next: string | undefined = path
  while (next) {
    const page: Page<T> = await sky<Page<T>>(accessToken, next)
    rows.push(...(page.value ?? []))
    if (rows.length >= maxRows) return { rows: rows.slice(0, maxRows), truncated: true }
    next = page.next_link || undefined
  }
  return { rows, truncated: false }
}
