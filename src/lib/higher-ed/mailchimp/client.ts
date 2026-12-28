// The Mailchimp Marketing API with the college's own API key. Requests go only to <dc>.api.mailchimp.com.

import 'server-only'
import { apiBase, dataCenter, fieldMap, listsPath, membersPath, mergeFieldsPath, type FieldMap, type MailchimpMember, type MergeField } from './map'

export class MailchimpAuthError extends Error {}
export class MailchimpError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class MailchimpSession {
  private readonly base: string
  constructor(private readonly apiKey: string) {
    const dc = dataCenter(apiKey)
    if (!dc) throw new MailchimpAuthError('That isn’t a Mailchimp API key. It looks like 32 letters and digits, a dash, and a code such as us6.')
    this.base = apiBase(dc)
  }

  private async get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${this.base}${path}`, {
        headers: { Authorization: `Basic ${Buffer.from(`nextchapter:${this.apiKey}`).toString('base64')}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(120_000),
      }).catch(() => {
        throw new MailchimpError('Mailchimp could not be reached.')
      })
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt * 5, 60) * 1000)
        continue
      }
      if (res.status === 401) throw new MailchimpAuthError('Mailchimp didn’t accept the API key. It may have been disabled; make a new one under Profile, Extras, API keys.')
      if (res.status === 403) throw new MailchimpError('The API key’s user can’t read audiences. Make the key as an account owner or admin.')
      if (res.status === 404) throw new MailchimpError('Mailchimp has no such audience. Pick it again.')
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { detail?: string }
        throw new MailchimpError(`Mailchimp answered ${res.status}${b.detail ? `: ${String(b.detail).slice(0, 200)}` : ''}.`)
      }
      return (await res.json()) as T
    }
  }

  /** The account's audiences, largest first. */
  async audiences(): Promise<{ id: string; name: string; members: number }[]> {
    const r = await this.get<{ lists?: { id?: string; name?: string; stats?: { member_count?: number; unsubscribe_count?: number } }[] }>(listsPath())
    return (r.lists ?? [])
      .filter((l): l is { id: string; name?: string; stats?: { member_count?: number; unsubscribe_count?: number } } => typeof l.id === 'string')
      .map((l) => ({ id: l.id, name: String(l.name || l.id).slice(0, 200), members: (l.stats?.member_count ?? 0) + (l.stats?.unsubscribe_count ?? 0) }))
      .sort((a, b) => b.members - a.members)
  }

  async fieldMap(listId: string): Promise<FieldMap> {
    const r = await this.get<{ merge_fields?: MergeField[] }>(mergeFieldsPath(listId))
    return fieldMap(r.merge_fields ?? [])
  }

  /** The audience's members, 1,000 a call, oldest sign-up first. */
  async *members(listId: string): AsyncGenerator<MailchimpMember[]> {
    for (let offset = 0; ; offset += 1000) {
      const r = await this.get<{ members?: MailchimpMember[]; total_items?: number }>(membersPath(listId, offset))
      const page = r.members ?? []
      yield page
      if (page.length < 1000 || offset + page.length >= (r.total_items ?? 0)) return
    }
  }
}
