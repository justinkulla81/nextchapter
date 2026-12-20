// Canvas LMS: the OAuth 2 flow for the college's own API developer key, and the user list.
//
// Canvas's API policy asks integrations used by more than one person to use OAuth, not hand-made tokens, so each
// college's Canvas admin creates an API developer key (Admin > Developer Keys > + Developer Key > API Key) with our
// redirect URI, turns it on, and gives us its Client ID and Key. A Canvas account admin then signs in once. Access
// tokens last an hour; the refresh token can be reused, so each sync starts by trading it for a fresh access token.
// https://canvas.instructure.com/doc/api/file.oauth.html, https://canvas.instructure.com/doc/api/file.oauth_endpoints.html

import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { CANVAS_SCOPE, nextLink, type CanvasUser } from './map'

export class CanvasAuthError extends Error {}
export class CanvasError extends Error {}

export type CanvasApp = { host: string; clientId: string; clientSecret: string }

export function redirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://launchyournextchapter.com').replace(/\/$/, '')
  return `${base}/api/auth/canvas/callback`
}

// ── OAuth state ─────────────────────────────────────────────────────────────
// Signed with the college's own developer key secret and bound to the staff member who started, so a callback someone
// else started cannot connect their Canvas to this college. Ten minutes to finish.

type State = { slug: string; userId: string; exp: number; n: string }

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url')

export function makeState(slug: string, userId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ slug, userId, exp: now + 10 * 60_000, n: randomBytes(8).toString('hex') } satisfies State)).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

/** The college the state names, unverified: the caller looks up its secret, then calls verifyState. */
export function stateSlug(state: string | null): string | null {
  try {
    const s = JSON.parse(Buffer.from(String(state).split('.')[0], 'base64url').toString('utf8')) as Partial<State>
    return typeof s.slug === 'string' && /^[a-z0-9-]{1,80}$/.test(s.slug) ? s.slug : null
  } catch {
    return null
  }
}

export function verifyState(state: string, secret: string, now = Date.now()): State | null {
  const [body, mac] = state.split('.')
  if (!body || !mac || !secret) return null
  const want = Buffer.from(sign(body, secret))
  const got = Buffer.from(mac)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as State
    return typeof s.slug === 'string' && typeof s.userId === 'string' && s.exp > now ? s : null
  } catch {
    return null
  }
}

export function authorizeUrl(app: CanvasApp, state: string): string {
  const q = new URLSearchParams({ client_id: app.clientId, response_type: 'code', redirect_uri: redirectUri(), state, scope: CANVAS_SCOPE, purpose: 'NextChapter roster sync' })
  return `https://${app.host}/login/oauth2/auth?${q}`
}

// ── Requests ────────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function checkHost(host: string) {
  try {
    await assertPublicHttpUrl(`https://${host}/`)
  } catch (e) {
    throw new CanvasError(e instanceof UnsafeUrlError ? `That Canvas address can’t be used: ${e.message}` : 'That Canvas address can’t be used.')
  }
}

async function call(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(60_000) }).catch(() => {
    throw new CanvasError('Canvas could not be reached. Check the address.')
  })
  if (res.status >= 300 && res.status < 400) throw new CanvasError('Canvas sent a redirect. Use the address you sign in to Canvas at.')
  return res
}

type Tokens = { accessToken: string; refreshToken: string; userName: string | null }

async function tokenRequest(app: CanvasApp, form: Record<string, string>): Promise<Tokens> {
  await checkHost(app.host)
  const res = await call(`https://${app.host}/login/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirectUri(), ...form }),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof json.access_token !== 'string') {
    // invalid_grant or invalid_client: the key was turned off or deleted, or the admin's sign-in was revoked.
    throw new CanvasAuthError(`Canvas didn’t accept the connection (${String(json.error_description ?? json.error ?? res.status).slice(0, 160)}). Check that the developer key is on, then sign in again.`)
  }
  const user = json.user as { name?: unknown } | undefined
  return {
    accessToken: json.access_token,
    // A refresh answer carries no new refresh token: the same one is used again.
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : form.refresh_token ?? '',
    userName: typeof user?.name === 'string' ? user.name.slice(0, 200) : null,
  }
}

export const exchangeCode = (app: CanvasApp, code: string) => tokenRequest(app, { grant_type: 'authorization_code', code })
export const refreshAccess = (app: CanvasApp, refreshToken: string) => tokenRequest(app, { grant_type: 'refresh_token', refresh_token: refreshToken })

/** Revokes the access token (best effort, on disconnect). */
export async function revoke(app: CanvasApp, accessToken: string): Promise<void> {
  await call(`https://${app.host}/login/oauth2/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => undefined)
}

/** One API GET. Waits out throttling (429, or Canvas's older 403 "Rate Limit Exceeded") up to three times. */
async function get(host: string, accessToken: string, url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await call(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } })
    const throttled = res.status === 429 || (res.status === 403 && /rate limit exceeded/i.test(await res.clone().text().catch(() => '')))
    if (throttled && attempt < 3) {
      await sleep(5_000 * (attempt + 1))
      continue
    }
    if (throttled) throw new CanvasError('Canvas is limiting how fast we can read. The sync tries again tonight.')
    if (res.status === 401) {
      const body = await res.text().catch(() => '')
      // Canvas answers 401 both for a bad token and for a user who lacks the permission.
      if (/not authorized|unauthorized to perform/i.test(body)) throw new CanvasError('The Canvas user who signed in can’t list the account’s users. Sign in again as a Canvas account admin.')
      throw new CanvasAuthError('Canvas stopped accepting the connection. Sign in to Canvas again.')
    }
    if (res.status === 403) throw new CanvasError('The developer key doesn’t allow listing users. Turn off Enforce Scopes on the key, or allow “List users in account”.')
    if (res.status === 404) throw new CanvasError(`Canvas at ${host} has no user list where we looked. Check the address.`)
    if (!res.ok) throw new CanvasError(`Canvas answered ${res.status}.`)
    return res
  }
}

/** The root account's users with a student enrollment, 100 a page, in id order. Yields each page. */
export async function* students(host: string, accessToken: string, maxRows: number): AsyncGenerator<CanvasUser[]> {
  await checkHost(host)
  let url: string | null = `https://${host}/api/v1/accounts/self/users?${new URLSearchParams({ enrollment_type: 'student', sort: 'id', order: 'asc', per_page: '100' })}`
  let read = 0
  while (url) {
    const res = await get(host, accessToken, url)
    const page = (await res.json().catch(() => null)) as unknown
    if (!Array.isArray(page)) throw new CanvasError('Canvas didn’t answer with a list of users.')
    read += page.length
    yield page as CanvasUser[]
    if (read >= maxRows) return
    url = nextLink(res.headers.get('link'), host)
  }
}
