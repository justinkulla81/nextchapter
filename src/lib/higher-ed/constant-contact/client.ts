// Constant Contact: the OAuth 2 flow for the college's own app, and the V3 API. Requests go only to
// authz.constantcontact.com (sign-in) and api.cc.email (the API).
//
// Access tokens last a day; the refresh token can rotate on every use (the app's "Rotating" setting), so freshSession
// saves the new one before anything else and tells a race (Sync now during the nightly run) from a revoke.
// https://developer.constantcontact.com/api_guide/server_flow.html

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { makeState, stateSlug, verifyState } from '../canvas/client'
import { API_BASE, AUTHORIZE_URL, REVOKE_URL, SCOPE, TOKEN_URL, contactsPath, customFieldsPath, fieldMap, listsPath, nextHref, type ConstantContact, type CustomField, type FieldMap } from './map'

export { makeState, stateSlug, verifyState }

export class ConstantContactAuthError extends Error {}
export class ConstantContactError extends Error {}

export type ConstantContactApp = { clientId: string; clientSecret: string }

export function redirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://launchyournextchapter.com').replace(/\/$/, '')
  return `${base}/api/auth/constant-contact/callback`
}

export function authorizeUrl(app: ConstantContactApp, state: string): string {
  const q = new URLSearchParams({ client_id: app.clientId, response_type: 'code', redirect_uri: redirectUri(), state, scope: SCOPE })
  return `${AUTHORIZE_URL}?${q}`
}

const basic = (app: ConstantContactApp) => `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}`

type Tokens = { accessToken: string; refreshToken: string }

async function tokenRequest(app: ConstantContactApp, form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basic(app), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  }).catch(() => {
    throw new ConstantContactError('Constant Contact’s sign-in service could not be reached.')
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof json.access_token !== 'string') {
    // invalid_grant or invalid_client: the app's secret changed, the app was deleted, or the sign-in was revoked.
    throw new ConstantContactAuthError(`Constant Contact didn’t accept the connection (${String(json.error_description ?? json.error ?? res.status).slice(0, 160)}). Check the app’s API key and secret, then sign in again.`)
  }
  const refreshToken = typeof json.refresh_token === 'string' ? json.refresh_token : form.refresh_token
  if (!refreshToken) throw new ConstantContactAuthError('Constant Contact sent no refresh token. Sign in again.')
  return { accessToken: json.access_token, refreshToken }
}

export const exchangeCode = (app: ConstantContactApp, code: string) => tokenRequest(app, { grant_type: 'authorization_code', code, redirect_uri: redirectUri() })
const refreshTokens = (app: ConstantContactApp, refreshToken: string) => tokenRequest(app, { grant_type: 'refresh_token', refresh_token: refreshToken })

/** Ends the sign-in at Constant Contact (best effort, on disconnect). */
export async function revoke(app: ConstantContactApp, refreshToken: string): Promise<void> {
  await fetch(REVOKE_URL, {
    method: 'POST',
    headers: { Authorization: basic(app), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token' }),
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined)
}

/** A session with a fresh access token. A new refresh token is saved before anything else happens. */
export async function freshSession(c: { id: string; clientId: string; clientSecret: string; refreshToken: string }): Promise<ConstantContactSession> {
  const app = { clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) }
  let t
  try {
    t = await refreshTokens(app, decryptToken(c.refreshToken))
  } catch (e) {
    // Another run may have spent a rotating token a moment ago: that is not a revoke.
    const now = await prisma.institutionConstantContactConnection.findUnique({ where: { id: c.id }, select: { refreshToken: true } })
    if (e instanceof ConstantContactAuthError && now?.refreshToken && now.refreshToken !== c.refreshToken) throw new ConstantContactError('Another sync was running. Try again in a few minutes.')
    throw e
  }
  if (t.refreshToken !== decryptToken(c.refreshToken)) {
    await prisma.institutionConstantContactConnection.update({ where: { id: c.id }, data: { refreshToken: encryptToken(t.refreshToken) } })
  }
  return new ConstantContactSession(t.accessToken)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class ConstantContactSession {
  constructor(private readonly accessToken: string) {}

  private async get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: { Authorization: `Bearer ${this.accessToken}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      }).catch(() => {
        throw new ConstantContactError('Constant Contact could not be reached.')
      })
      // Four requests a second per app: a 429 waits and tries again.
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt * 2, 60) * 1000)
        continue
      }
      if (res.status === 429) throw new ConstantContactError('Constant Contact is limiting how fast we can read (the app’s daily limit, maybe). The sync tries again tonight.')
      if (res.status === 401) throw new ConstantContactAuthError('Constant Contact stopped accepting the connection. Sign in to Constant Contact again.')
      if (res.status === 403) throw new ConstantContactError('The Constant Contact user who signed in can’t read contacts. Sign in as the account owner or an account manager.')
      if (res.status === 404) throw new ConstantContactError('Constant Contact has no such list. Pick it again.')
      if (!res.ok) throw new ConstantContactError(`Constant Contact answered ${res.status}.`)
      return (await res.json()) as T
    }
  }

  /** The account's active contact lists, largest first. */
  async lists(): Promise<{ id: string; name: string; members: number }[]> {
    const r = await this.get<{ lists?: { list_id?: string; name?: string; membership_count?: number }[] }>(listsPath())
    return (r.lists ?? [])
      .filter((l): l is { list_id: string; name?: string; membership_count?: number } => typeof l.list_id === 'string')
      .map((l) => ({ id: l.list_id, name: String(l.name || l.list_id).slice(0, 200), members: l.membership_count ?? 0 }))
      .sort((a, b) => b.members - a.members)
  }

  async fieldMap(): Promise<FieldMap> {
    const r = await this.get<{ custom_fields?: CustomField[] }>(customFieldsPath())
    return fieldMap(r.custom_fields ?? [])
  }

  /** The list's contacts, 500 a call. */
  async *contacts(listId: string): AsyncGenerator<ConstantContact[]> {
    let path: string | null = contactsPath(listId)
    while (path) {
      const r: { contacts?: ConstantContact[]; _links?: { next?: { href?: string } } } = await this.get(path)
      yield r.contacts ?? []
      path = nextHref(r._links?.next?.href)
    }
  }
}
