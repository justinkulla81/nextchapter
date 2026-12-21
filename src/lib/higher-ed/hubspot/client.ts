// HubSpot's CRM API with a service key (Authorization: Bearer pat-...). Every request goes to api.hubapi.com.
//   GET  /crm/v3/lists/{listId}                         the list's name
//   GET  /crm/v3/lists/{listId}/memberships/join-order  members, 250 a page (limit, after; results[].recordId)
//   POST /crm/v3/objects/contacts/batch/read            100 contacts a call with chosen properties
//   GET  /crm/v3/properties/0-1                         the account's contact properties
// Private apps and service keys get 100 to 190 requests per 10 seconds; calls here are spaced 110 ms apart.

import 'server-only'

export class HubSpotAuthError extends Error {}
export class HubSpotError extends Error {}

const BASE = 'https://api.hubapi.com'
const TIMEOUT_MS = 60_000
const SPACING_MS = 110

export class HubSpotSession {
  private last = 0
  constructor(private readonly key: string) {}

  private async call<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}, retried = false): Promise<T> {
    const wait = this.last + SPACING_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    this.last = Date.now()
    const res = await fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      redirect: 'manual',
      headers: { Authorization: `Bearer ${this.key}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new HubSpotError('HubSpot could not be reached.')
    })
    if (res.status === 429 && !retried) {
      await new Promise((r) => setTimeout(r, 10_000))
      return this.call<T>(path, init, true)
    }
    const body = (await res.json().catch(() => null)) as (T & { message?: string; category?: string }) | null
    if (res.status === 401) throw new HubSpotAuthError('HubSpot didn’t accept the service key. It may have been rotated or deleted: create or copy the current key.')
    if (res.status === 403) throw new HubSpotError(`The service key is missing a scope${body?.message ? `: ${String(body.message).slice(0, 160)}` : ''}. Give it crm.lists.read, crm.objects.contacts.read and crm.schemas.contacts.read.`)
    if (res.status === 404) throw new HubSpotError('HubSpot has no list with that ID. Check the number in the list’s address.')
    if (res.status === 429) throw new HubSpotError('HubSpot is limiting requests right now. The next sync tries again.')
    if (!res.ok || !body) throw new HubSpotError(`HubSpot answered ${res.status}${body?.message ? `: ${String(body.message).slice(0, 200)}` : '.'}`)
    return body
  }

  /** The list's name and object type (0-1 is contacts). */
  async list(listId: string): Promise<{ name: string; objectTypeId: string | null }> {
    const r = await this.call<{ list?: { name?: string; objectTypeId?: string }; name?: string; objectTypeId?: string }>(`/crm/v3/lists/${encodeURIComponent(listId)}`)
    const l = r.list ?? r
    return { name: String(l.name ?? `List ${listId}`), objectTypeId: l.objectTypeId ?? null }
  }

  /** The names of the account's contact properties (empty if the key can't read them). */
  async contactProperties(): Promise<string[]> {
    try {
      const r = await this.call<{ results?: { name: string }[] }>('/crm/v3/properties/0-1')
      return (r.results ?? []).map((p) => p.name)
    } catch (e) {
      if (e instanceof HubSpotAuthError) throw e
      return []
    }
  }

  /** Pages of contacts in the list, with the given properties, up to `max` members. */
  async *contacts(listId: string, properties: string[], max: number): AsyncGenerator<{ id: string; properties: Record<string, unknown> }[]> {
    let after: string | undefined
    let n = 0
    while (n < max) {
      const q = new URLSearchParams({ limit: '250', ...(after ? { after } : {}) })
      const page = await this.call<{ results?: { recordId: string | number }[]; paging?: { next?: { after?: string } } }>(`/crm/v3/lists/${encodeURIComponent(listId)}/memberships/join-order?${q}`)
      const ids = (page.results ?? []).map((r) => String(r.recordId))
      n += ids.length
      for (let i = 0; i < ids.length; i += 100) {
        const r = await this.call<{ results?: { id: string; properties: Record<string, unknown> }[] }>('/crm/v3/objects/contacts/batch/read', { method: 'POST', body: { properties, inputs: ids.slice(i, i + 100).map((id) => ({ id })) } })
        yield r.results ?? []
      }
      after = page.paging?.next?.after
      if (!after || !ids.length) break
    }
  }
}
