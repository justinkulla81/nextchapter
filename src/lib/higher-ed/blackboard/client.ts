// Blackboard Learn REST with the college's own Developer Portal application (client credentials). Requests go only to
// the college's Learn address.

import 'server-only'
import { API, nextPage, roleChoices, usersPath, type LearnRole, type LearnUser } from './map'

export class LearnAuthError extends Error {}
export class LearnError extends Error {}

export type LearnLogin = { host: string; appKey: string; appSecret: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class LearnSession {
  private token: string | null = null
  private expires = 0
  constructor(private readonly l: LearnLogin) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(`https://${this.l.host}${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${this.l.appKey}:${this.l.appSecret}`).toString('base64')}` },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new LearnError('Your Blackboard could not be reached. Check the address.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
    if (res.status === 404 || (res.status >= 300 && res.status < 400)) throw new LearnError('That address doesn’t answer like Blackboard Learn. Enter the address you sign in to Blackboard at.')
    if (!res.ok || !body.access_token) {
      throw new LearnAuthError(
        `Blackboard didn’t accept the application${body.error_description ? ` (${body.error_description.slice(0, 160)})` : ''}. Check the key and secret, and that a system admin added the Application ID under REST API Integrations and turned it on.`,
      )
    }
    this.token = body.access_token
    this.expires = Date.now() + (body.expires_in ?? 3600) * 1000
    return this.token
  }

  private async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `https://${this.l.host}${pathOrUrl}`
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${await this.auth()}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(90_000),
      }).catch(() => {
        throw new LearnError('Your Blackboard could not be reached.')
      })
      if ((res.status === 429 || res.status === 503) && attempt < 4) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt * 5, 60) * 1000)
        continue
      }
      if (res.status === 401) throw new LearnAuthError('Blackboard refused the application’s token. Check the integration is still on under REST API Integrations.')
      if (res.status === 403) {
        throw new LearnError('The integration’s Learn user can’t see users or institution roles. Give its role the entitlements system.user.VIEW and system.institutionrole.VIEW.')
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string }
        throw new LearnError(`Blackboard answered ${res.status}${body.message ? `: ${String(body.message).slice(0, 200)}` : ''}.`)
      }
      return (await res.json()) as T
    }
  }

  /** The institution roles to choose from, alumni first. */
  async roles(): Promise<{ id: string; name: string }[]> {
    const out: LearnRole[] = []
    let url: string | null = `${API}/institutionRoles?limit=100&fields=id,roleId,name,custom`
    for (let i = 0; url && i < 20; i++) {
      const page: { results?: LearnRole[]; paging?: { nextPage?: string } } = await this.get(url)
      out.push(...(page.results ?? []))
      const next = page.paging?.nextPage
      url = typeof next === 'string' && next.startsWith(`${API}/institutionRoles`) ? next : null
    }
    return roleChoices(out)
  }

  /** The users in a role, 100 a page. */
  async *users(roleId: string): AsyncGenerator<LearnUser[]> {
    let url: string | null = usersPath(roleId)
    while (url) {
      const page: { results?: LearnUser[]; paging?: { nextPage?: string } } = await this.get(url)
      yield page.results ?? []
      url = nextPage(page.paging?.nextPage, this.l.host)
    }
  }
}
