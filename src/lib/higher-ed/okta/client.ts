// The Okta management API with the college's own read-only API token. Requests go only to the college's Okta address.

import 'server-only'
import { groupSearchPath, isGroupId, membersPath, nextLink, type OktaGroup, type OktaUser } from './map'

export class OktaAuthError extends Error {}
export class OktaError extends Error {}

export type OktaLogin = { host: string; apiToken: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class OktaSession {
  constructor(private readonly l: OktaLogin) {}

  private async get(pathOrUrl: string): Promise<Response> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `https://${this.l.host}${pathOrUrl}`
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        headers: { Authorization: `SSWS ${this.l.apiToken}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(90_000),
      }).catch(() => {
        throw new OktaError('Your Okta could not be reached. Check the address.')
      })
      if ((res.status === 429 || res.status === 503) && attempt < 4) {
        // X-Rate-Limit-Reset is the epoch second the limit resets.
        const reset = Number(res.headers.get('x-rate-limit-reset'))
        const wait = reset ? reset * 1000 - Date.now() + 1000 : 2 ** attempt * 5000
        await sleep(Math.min(Math.max(wait, 1000), 60_000))
        continue
      }
      if (res.status === 401) throw new OktaAuthError('Okta didn’t accept the API token. Tokens stop working if they go 30 days unused or their admin is deactivated. Make a new one.')
      if (res.status === 403) throw new OktaError('The API token can’t read groups. Make it as an admin with the Read-Only Administrator role (or Group Administrator for this group).')
      if (res.status === 404) throw new OktaError('Okta has no such group, or that address isn’t an Okta org. Check the address and pick the group again.')
      if (res.status >= 300 && res.status < 400) throw new OktaError('That address doesn’t answer like Okta. Enter your org’s address, such as northfield.okta.com.')
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { errorSummary?: string }
        throw new OktaError(`Okta answered ${res.status}${body.errorSummary ? `: ${String(body.errorSummary).slice(0, 200)}` : ''}.`)
      }
      return res
    }
  }

  /** Groups whose names start with the search, or the one group a pasted ID names. */
  async groups(q: string): Promise<{ id: string; name: string }[]> {
    const list: OktaGroup[] = isGroupId(q) ? [(await (await this.get(`/api/v1/groups/${encodeURIComponent(q)}`)).json()) as OktaGroup] : ((await (await this.get(groupSearchPath(q))).json()) as OktaGroup[])
    return (Array.isArray(list) ? list : [])
      .filter((g): g is OktaGroup & { id: string } => typeof g.id === 'string' && isGroupId(g.id))
      .map((g) => ({ id: g.id, name: String(g.profile?.name || g.id).slice(0, 200) }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /** The group's members, 200 a page. */
  async *members(groupId: string): AsyncGenerator<OktaUser[]> {
    let url: string | null = membersPath(groupId)
    while (url) {
      const res = await this.get(url)
      const page = (await res.json()) as OktaUser[]
      yield Array.isArray(page) ? page : []
      url = nextLink(res.headers.get('link'), this.l.host, groupId)
    }
  }
}
