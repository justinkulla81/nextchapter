// The Emma API with the college's own public and private key. Requests go only to api.e2ma.net.

import 'server-only'
import { API_BASE, PER_PAGE, fieldMap, fieldsPath, groupsPath, isAccountId, membersPath, type EmmaField, type EmmaMember, type FieldMap } from './map'

export class EmmaAuthError extends Error {}
export class EmmaError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class EmmaSession {
  constructor(
    private readonly accountId: string,
    private readonly publicKey: string,
    private readonly privateKey: string,
  ) {
    if (!isAccountId(accountId)) throw new EmmaError('The account ID is a number.')
  }

  private async get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API_BASE}${path}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${this.publicKey}:${this.privateKey}`).toString('base64')}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      }).catch(() => {
        throw new EmmaError('Emma could not be reached.')
      })
      // 180 calls a minute; past it Emma answers 403 "Rate Limit Exceeded".
      const limited = res.status === 429 || (res.status === 403 && /rate limit/i.test(await res.clone().text().catch(() => '')))
      if ((limited || res.status >= 500) && attempt < 4) {
        await sleep(limited ? 20_000 : 2 ** attempt * 3_000)
        continue
      }
      if (limited) throw new EmmaError('Emma is limiting how fast we can read. The sync tries again tonight.')
      if (res.status === 401 || res.status === 403) throw new EmmaAuthError('Emma didn’t accept the API keys for that account. Check the account ID, or generate new keys on the API Key tab.')
      if (res.status === 404) throw new EmmaError('Emma has no such account or group. Check the account ID, or pick the group again.')
      if (!res.ok) throw new EmmaError(`Emma answered ${res.status}.`)
      return (await res.json()) as T
    }
  }

  /** The account's groups, largest first. */
  async groups(): Promise<{ id: string; name: string; members: number }[]> {
    const r = await this.get<{ member_group_id?: number | string; group_name?: string; active_count?: number; optout_count?: number; deleted_at?: string | null }[]>(groupsPath(this.accountId))
    return (Array.isArray(r) ? r : [])
      .filter((g) => g.member_group_id !== undefined && g.member_group_id !== null && !g.deleted_at)
      .map((g) => ({ id: String(g.member_group_id), name: String(g.group_name || g.member_group_id).slice(0, 200), members: (g.active_count ?? 0) + (g.optout_count ?? 0) }))
      .sort((a, b) => b.members - a.members)
  }

  async fieldMap(): Promise<FieldMap> {
    const r = await this.get<EmmaField[]>(fieldsPath(this.accountId))
    return fieldMap(Array.isArray(r) ? r : [])
  }

  /** The group's members, 500 a call. */
  async *members(groupId: string): AsyncGenerator<EmmaMember[]> {
    for (let start = 0; ; start += PER_PAGE) {
      const r = await this.get<EmmaMember[]>(membersPath(this.accountId, groupId, start))
      const page = Array.isArray(r) ? r : []
      yield page
      if (page.length < PER_PAGE) return
    }
  }
}
