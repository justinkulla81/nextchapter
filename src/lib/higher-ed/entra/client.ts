// Microsoft Graph with the college's own Entra app (client credentials). Requests go only to login.microsoftonline.com
// and graph.microsoft.com.

import 'server-only'
import { GRAPH, groupSearchPath, isGuid, membersPath, nextLink, type GraphUser } from './map'

export class EntraAuthError extends Error {}
export class EntraError extends Error {}

export type EntraLogin = { tenantId: string; clientId: string; clientSecret: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class EntraSession {
  private token: string | null = null
  private expires = 0
  constructor(private readonly l: EntraLogin) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(this.l.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.l.clientId, client_secret: this.l.clientSecret, scope: `${GRAPH}/.default` }),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new EntraError('Microsoft sign-in could not be reached.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
    if (!res.ok || !body.access_token) {
      const why = (body.error_description ?? '').split('\n')[0].replace(/^AADSTS\d+:\s*/, '')
      throw new EntraAuthError(`Microsoft didn’t accept the app’s credentials${why ? `: ${why.slice(0, 200)}` : '.'} Check the tenant ID, client ID and secret (secrets expire).`)
    }
    this.token = body.access_token
    this.expires = Date.now() + (body.expires_in ?? 3600) * 1000
    return this.token
  }

  private async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${GRAPH}${pathOrUrl}`
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        // eventual consistency is required with $search, $count and an OData cast.
        headers: { Authorization: `Bearer ${await this.auth()}`, Accept: 'application/json', ConsistencyLevel: 'eventual' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(90_000),
      }).catch(() => {
        throw new EntraError('Microsoft Graph could not be reached.')
      })
      if ((res.status === 429 || res.status === 503) && attempt < 4) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt * 5, 60) * 1000)
        continue
      }
      if (res.status === 401) throw new EntraAuthError('Microsoft Graph refused the app’s token. Check the app still has its secret and permissions.')
      if (res.status === 403) throw new EntraError('The app can’t read groups and their members. Give it the application permissions GroupMember.Read.All and User.Read.All, and grant admin consent.')
      if (res.status === 404) throw new EntraError('Microsoft has no such group. Pick it again.')
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
        throw new EntraError(`Microsoft Graph answered ${res.status}${body.error?.message ? `: ${body.error.message.slice(0, 200)}` : ''}.`)
      }
      return (await res.json()) as T
    }
  }

  /** Groups whose names match the search, or the one group a pasted object ID names. */
  async groups(q: string): Promise<{ id: string; name: string }[]> {
    if (isGuid(q)) {
      const g = await this.get<{ id?: string; displayName?: string }>(`/v1.0/groups/${encodeURIComponent(q)}?$select=id,displayName`)
      return g.id ? [{ id: g.id, name: String(g.displayName ?? g.id).slice(0, 200) }] : []
    }
    const r = await this.get<{ value?: { id?: string; displayName?: string }[] }>(groupSearchPath(q))
    return (r.value ?? [])
      .filter((g): g is { id: string; displayName?: string } => typeof g.id === 'string')
      .map((g) => ({ id: g.id, name: String(g.displayName ?? g.id).slice(0, 200) }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** The group's user members (nested groups included), up to 999 a page. */
  async *members(groupId: string): AsyncGenerator<GraphUser[]> {
    let url: string | null = membersPath(groupId)
    while (url) {
      const page: { value?: GraphUser[]; '@odata.nextLink'?: string } = await this.get(url)
      yield page.value ?? []
      url = nextLink(page['@odata.nextLink'])
    }
  }
}
