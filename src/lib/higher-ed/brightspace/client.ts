// D2L Brightspace: the OAuth 2.0 authorization-code flow for the college's own registered app, and the enrollment list.
//
// Brightspace refresh tokens are single use: each refresh returns a new access token and refresh token pair, so the
// caller saves the new refresh token at once. Client authentication on the token request is the client ID and secret
// in the form body (client_secret_post).

import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { AUTHORIZE_URL, BRIGHTSPACE_SCOPES, TOKEN_URL, findRoleId, lpVersion, type OrgUnitUser } from './map'

export class BrightspaceAuthError extends Error {}
export class BrightspaceError extends Error {}

export type BrightspaceApp = { clientId: string; clientSecret: string }

export function redirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://launchyournextchapter.com').replace(/\/$/, '')
  return `${base}/api/auth/brightspace/callback`
}

// ── OAuth state: signed with the college's client secret and bound to the staff member who started. ──

type State = { slug: string; userId: string; exp: number; n: string }

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url')

export function makeState(slug: string, userId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ slug, userId, exp: now + 10 * 60_000, n: randomBytes(8).toString('hex') } satisfies State)).toString('base64url')
  return `${body}.${sign(body, secret)}`
}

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

export function authorizeUrl(app: BrightspaceApp, state: string): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: app.clientId, redirect_uri: redirectUri(), scope: BRIGHTSPACE_SCOPES, state })
  return `${AUTHORIZE_URL}?${q}`
}

// ── Tokens ──

export type Tokens = { accessToken: string; refreshToken: string }

async function tokenRequest(app: BrightspaceApp, form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...form }),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  }).catch(() => {
    throw new BrightspaceError('Brightspace’s sign-in service could not be reached.')
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof json.access_token !== 'string') {
    throw new BrightspaceAuthError(`Brightspace didn’t accept the connection (${String(json.error_description ?? json.error ?? res.status).slice(0, 160)}). Check the app is registered with refresh tokens on, then sign in again.`)
  }
  if (typeof json.refresh_token !== 'string') throw new BrightspaceAuthError('Brightspace sent no refresh token. Turn on “Enable refresh tokens” on the app, then sign in again.')
  return { accessToken: json.access_token, refreshToken: json.refresh_token }
}

export const exchangeCode = (app: BrightspaceApp, code: string) => tokenRequest(app, { grant_type: 'authorization_code', code, redirect_uri: redirectUri() })
export const refreshTokens = (app: BrightspaceApp, refreshToken: string) => tokenRequest(app, { grant_type: 'refresh_token', refresh_token: refreshToken })

// ── API ──

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class BrightspaceSession {
  private checked = false
  constructor(
    private readonly host: string,
    private readonly accessToken: string,
  ) {}

  private async get<T>(path: string): Promise<T> {
    if (!this.checked) {
      try {
        await assertPublicHttpUrl(`https://${this.host}/`)
      } catch (e) {
        throw new BrightspaceError(e instanceof UnsafeUrlError ? `That Brightspace address can’t be used: ${e.message}` : 'That Brightspace address can’t be used.')
      }
      this.checked = true
    }
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://${this.host}${path}`, {
        headers: { Authorization: `Bearer ${this.accessToken}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      }).catch(() => {
        throw new BrightspaceError('Brightspace could not be reached. Check the address.')
      })
      if (res.status === 429 && attempt < 3) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 5, 60) * 1000)
        continue
      }
      if (res.status === 429) throw new BrightspaceError('Brightspace is limiting how fast we can read. The sync tries again tonight.')
      if (res.status >= 300 && res.status < 400) throw new BrightspaceError('Brightspace sent a redirect. Use the address you sign in to Brightspace at.')
      if (res.status === 401) throw new BrightspaceAuthError('Brightspace stopped accepting the connection. Sign in to Brightspace again.')
      if (res.status === 403) {
        const body = (await res.text().catch(() => '')).slice(0, 300)
        if (/invalid token/i.test(body)) throw new BrightspaceAuthError('Brightspace stopped accepting the connection. Sign in to Brightspace again.')
        throw new BrightspaceError('The Brightspace user who signed in can’t read the organization’s enrollments. Sign in as an admin whose role can view user enrollments.')
      }
      if (res.status === 404) throw new BrightspaceError(`Brightspace at ${this.host} has no such list. Check the address.`)
      if (!res.ok) throw new BrightspaceError(`Brightspace answered ${res.status}.`)
      return (await res.json()) as T
    }
  }

  /** The site's newest lp API version and its organization ID. */
  async site(): Promise<{ version: string; orgId: string }> {
    const version = lpVersion(await this.get<unknown>('/d2l/api/versions/'))
    if (!version) throw new BrightspaceError('Brightspace didn’t say which API versions it supports.')
    const org = await this.get<{ Identifier?: unknown }>(`/d2l/api/lp/${version}/organization/info`)
    if (org?.Identifier === undefined) throw new BrightspaceError('Brightspace didn’t say what its organization is.')
    return { version, orgId: String(org.Identifier) }
  }

  /** The role's ID, or null when the roles list can't be read (the enrollments are then filtered by role name). */
  async roleId(version: string, roleName: string): Promise<string | null> {
    try {
      return findRoleId(await this.get<unknown>(`/d2l/api/lp/${version}/roles/`), roleName)
    } catch (e) {
      if (e instanceof BrightspaceAuthError) throw e
      return null
    }
  }

  /** Active organization-level enrollments, a page at a time. */
  async *enrollments(version: string, orgId: string, roleId: string | null): AsyncGenerator<OrgUnitUser[]> {
    let bookmark = ''
    for (;;) {
      const q = new URLSearchParams({ isActive: 'true' })
      if (roleId) q.set('roleId', roleId)
      if (bookmark) q.set('bookmark', bookmark)
      const page = await this.get<{ PagingInfo?: { Bookmark?: string; HasMoreItems?: boolean }; Items?: OrgUnitUser[] }>(`/d2l/api/lp/${version}/enrollments/orgUnits/${encodeURIComponent(orgId)}/users/?${q}`)
      if (!page || !Array.isArray(page.Items)) throw new BrightspaceError('Brightspace didn’t answer with a list of enrollments.')
      yield page.Items
      const next = page.PagingInfo?.Bookmark
      if (!page.PagingInfo?.HasMoreItems || !next || next === bookmark) return
      bookmark = next
    }
  }
}
