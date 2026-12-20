// Google Directory API with the college's own service account (domain-wide delegation, acting for an admin it names).
// Requests go only to oauth2.googleapis.com and admin.googleapis.com.

import 'server-only'
import { createSign } from 'node:crypto'
import { DIRECTORY, GOOGLE_SCOPES, TOKEN_URL, membersPath, usersPath, type DirectoryUser, type Member, type ServiceKey } from './map'

export class GoogleGroupsAuthError extends Error {}
export class GoogleGroupsError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url')

export class GoogleDirectorySession {
  private token: string | null = null
  private expires = 0
  constructor(private readonly key: ServiceKey, private readonly adminEmail: string) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const now = Math.floor(Date.now() / 1000)
    const body = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: this.key.clientEmail, sub: this.adminEmail, scope: GOOGLE_SCOPES.join(' '), aud: TOKEN_URL, iat: now, exp: now + 3600 }))}`
    let signature: string
    try {
      signature = createSign('RSA-SHA256').update(body).sign(this.key.privateKey, 'base64url')
    } catch {
      throw new GoogleGroupsAuthError('The service account’s private key couldn’t be read. Paste the JSON key again.')
    }
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${signature}` }),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new GoogleGroupsError('Google sign-in could not be reached.')
    })
    const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
    if (!res.ok || !j.access_token) {
      if (j.error === 'unauthorized_client') throw new GoogleGroupsAuthError(`Google says the service account isn’t allowed these scopes. In the Admin console, add its client ID ${this.key.clientId} under Domain Wide Delegation with the three read-only scopes (it can take a few minutes to apply).`)
      if (j.error === 'invalid_grant') throw new GoogleGroupsAuthError('Google didn’t accept the sign-in. Check the admin email is a real admin in your domain, and that the key hasn’t been deleted.')
      throw new GoogleGroupsAuthError(`Google didn’t accept the service account${j.error_description ? `: ${j.error_description.slice(0, 200)}` : '.'}`)
    }
    this.token = j.access_token
    this.expires = Date.now() + (j.expires_in ?? 3600) * 1000
    return this.token
  }

  private async get<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${await this.auth()}`, Accept: 'application/json' }, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(60_000) }).catch(() => {
        throw new GoogleGroupsError('Google could not be reached.')
      })
      const retryable = res.status === 429 || res.status === 503 || (res.status === 403 && /userRateLimitExceeded|quotaExceeded|rateLimitExceeded/.test(await res.clone().text().catch(() => '')))
      if (retryable && attempt < 5) {
        await sleep(2 ** attempt * 1000 + Math.floor(Math.random() * 1000))
        continue
      }
      if (res.status === 401) throw new GoogleGroupsAuthError('Google stopped accepting the service account. Check its key and Domain Wide Delegation.')
      if (res.status === 403) throw new GoogleGroupsError('Google refused the read. The admin you named must be able to see groups and users, and the Admin SDK API must be on in the service account’s Cloud project.')
      if (res.status === 404) throw new GoogleGroupsError('Google has no group with that address in your domain.')
      if (!res.ok) throw new GoogleGroupsError(`Google answered ${res.status}.`)
      return (await res.json()) as T
    }
  }

  async group(groupKey: string): Promise<{ email: string; name: string; members: number | null }> {
    const g = await this.get<{ email?: string; name?: string; directMembersCount?: string }>(`${DIRECTORY}/groups/${encodeURIComponent(groupKey)}`)
    return { email: String(g.email ?? groupKey), name: String(g.name ?? groupKey).slice(0, 200), members: g.directMembersCount ? Number(g.directMembersCount) : null }
  }

  /** A check that every scope works: one page of the group's members and one page of the domain's users. */
  async check(groupKey: string): Promise<{ members: number; hasMore: boolean }> {
    const page: { members?: Member[]; nextPageToken?: string } = await this.get(membersPath(groupKey))
    await this.get(usersPath())
    return { members: (page.members ?? []).filter((m) => m.type === 'USER').length, hasMore: !!page.nextPageToken }
  }

  /** The group's people (nested groups expanded), 200 a page. */
  async members(groupKey: string): Promise<Member[]> {
    const out: Member[] = []
    let token: string | undefined
    do {
      const page: { members?: Member[]; nextPageToken?: string } = await this.get(membersPath(groupKey, token))
      out.push(...(page.members ?? []).filter((m) => m.type === 'USER'))
      token = page.nextPageToken
    } while (token)
    return out
  }

  /** The domain's users with the given IDs, read 500 a page until all are found or the domain ends. */
  async users(ids: Set<string>, deadline: number): Promise<Map<string, DirectoryUser>> {
    const found = new Map<string, DirectoryUser>()
    let token: string | undefined
    do {
      if (Date.now() > deadline) throw new GoogleGroupsError('Your domain has too many accounts to read in one run. Ask us to raise the limit.')
      const page: { users?: DirectoryUser[]; nextPageToken?: string } = await this.get(usersPath(token))
      for (const u of page.users ?? []) if (u.id && ids.has(u.id)) found.set(u.id, u)
      token = page.nextPageToken
    } while (token && found.size < ids.size)
    return found
  }
}
