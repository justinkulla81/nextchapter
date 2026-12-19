// Populi API v2 with an API key (Bearer sk_...). A Populi Account Administrator creates the key (Account & Settings,
// API, Keys) and gives it a role that can read people and tags (Academic Auditor is enough for GET /people and
// GET /tags). Parameters go in the "parameters" URL value, which Populi accepts in place of a JSON body on GET.
// Rate limits: 50 requests a minute (100 at night, Pacific); calls here are spaced 1.3 s apart.

import 'server-only'

export class PopuliAuthError extends Error {}
export class PopuliError extends Error {}

const TIMEOUT_MS = 120_000
const SPACING_MS = 1300
const API_VERSION = '2026-12-01'

type PopuliList<T> = { object?: string; data?: T[]; has_more?: boolean; next_page?: string | null }

export class PopuliSession {
  private last = 0
  constructor(private readonly l: { host: string; key: string }) {}

  async get<T>(route: string, params?: Record<string, unknown>): Promise<T> {
    const wait = this.last + SPACING_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    this.last = Date.now()
    const url = new URL(`https://${this.l.host}/api2/${route}`)
    if (params) url.searchParams.set('parameters', JSON.stringify(params))
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { Authorization: `Bearer ${this.l.key}`, Accept: 'application/json', API_VERSION },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new PopuliError('Populi could not be reached. Check the address.')
    })
    const body = (await res.json().catch(() => null)) as (T & { object?: string; message?: string; type?: string }) | null
    if (res.status === 401) throw new PopuliAuthError('Populi didn’t accept the API key. Check it is active in Account & Settings, API.')
    if (res.status === 403) throw new PopuliError('The API key’s role can’t read people or tags. Give the key the Academic Auditor role.')
    if (res.status === 429) throw new PopuliError('Populi is limiting requests right now. The next sync tries again.')
    if (res.status >= 300 && res.status < 400) throw new PopuliError('Populi sent a redirect. Enter the address exactly as you sign in to Populi.')
    if (!res.ok || !body || body.object === 'error') throw new PopuliError(`Populi answered ${res.status}${body?.message ? `: ${String(body.message).slice(0, 200)}` : '.'}`)
    return body
  }

  /** The school's tags, to pick the one that marks the people to bring in. */
  async tags(): Promise<{ id: string; name: string }[]> {
    const out: { id: string; name: string }[] = []
    let page: string | undefined
    for (let i = 0; i < 20; i++) {
      const r: PopuliList<{ id: number; name: string }> = await this.get('tags', page ? { page } : undefined)
      out.push(...(r.data ?? []).map((t) => ({ id: String(t.id), name: t.name })))
      if (!r.next_page) break
      page = r.next_page
    }
    return out.sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Pages of people matching the filter (1,000 a page), following next_page, up to `max`. */
  async *people(filter: unknown, max: number): AsyncGenerator<Record<string, unknown>[]> {
    let page: string | undefined
    let n = 0
    while (n < max) {
      const r: PopuliList<Record<string, unknown>> = await this.get('people', { filter, limit: 1000, ...(page ? { page } : {}) })
      const rows = r.data ?? []
      n += rows.length
      yield rows
      // has_more is true on every page of a multi-page list, the last included: next_page is the signal.
      if (!r.next_page || !rows.length) break
      page = r.next_page
    }
  }
}
