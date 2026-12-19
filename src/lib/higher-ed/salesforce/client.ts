// Salesforce REST API with the OAuth 2.0 client credentials flow, for Education Cloud (and EDA) orgs. The college
// creates an app in its own org (a connected app or an external client app: OAuth on, "Enable Client Credentials
// Flow", a run-as integration user with read access to Contacts and list views) and gives NextChapter its consumer
// key and secret. Every request goes to the org's own My Domain host.
//   POST https://<my domain>/services/oauth2/token   grant_type=client_credentials&client_id=&client_secret=
//   GET  https://<my domain>/services/data/v62.0/...  Authorization: Bearer <token>
// https://help.salesforce.com/s/articleView?id=sf.connected_app_client_credentials_setup.htm

import 'server-only'

export class SalesforceAuthError extends Error {}
export class SalesforceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

export type SalesforceLogin = { host: string; clientId: string; clientSecret: string }

const API = '/services/data/v62.0'
const TIMEOUT_MS = 120_000

type QueryPage = { records?: Record<string, unknown>[]; done?: boolean; nextRecordsUrl?: string; totalSize?: number }

export class SalesforceSession {
  private token: string | null = null
  private expires = 0
  constructor(private readonly l: SalesforceLogin) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(`https://${this.l.host}/services/oauth2/token`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.l.clientId, client_secret: this.l.clientSecret }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new SalesforceError('Salesforce could not be reached. Check the My Domain address.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string; error_description?: string }
    if (!res.ok || !body.access_token) {
      const why = body.error_description ?? body.error ?? ''
      throw new SalesforceAuthError(`Salesforce didn’t accept the app${why ? `: ${why.slice(0, 200)}` : '.'} Check the consumer key and secret, that the client credentials flow is on, and that it has a run-as user.`)
    }
    this.token = body.access_token
    // Salesforce doesn't say how long the token lasts (the org's session timeout); renew after 30 minutes.
    this.expires = Date.now() + 30 * 60_000
    return this.token
  }

  /** GET a path under the REST API, or a nextRecordsUrl (which starts with /services/data/). */
  async get<T>(path: string): Promise<T> {
    const full = path.startsWith('/services/data/') ? path : `${API}${path}`
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://${this.l.host}${full}`, {
        redirect: 'manual',
        headers: { Authorization: `Bearer ${await this.auth()}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => {
        throw new SalesforceError('Salesforce could not be reached.')
      })
      if (res.status === 401 && attempt === 0) {
        this.token = null // the session ran out early: sign in again once
        continue
      }
      if (res.status === 401) throw new SalesforceAuthError('Salesforce stopped accepting the app’s session. Check that the app and its run-as user are still active.')
      if (res.status >= 300 && res.status < 400) throw new SalesforceError('Salesforce sent a redirect. Enter the org’s My Domain address exactly as Setup > My Domain shows it.')
      const body = (await res.json().catch(() => null)) as unknown
      if (!res.ok) {
        const first = Array.isArray(body) ? (body[0] as { message?: string; errorCode?: string } | undefined) : undefined
        if (res.status === 403 && first?.errorCode === 'REQUEST_LIMIT_EXCEEDED') throw new SalesforceError('The org has used its API calls for the day. The sync tries again tomorrow.', 403)
        if (res.status === 403) throw new SalesforceError('The run-as user can’t read this. Give its permission set read access to Contacts and list views, and API Enabled.', 403)
        throw new SalesforceError(`Salesforce answered ${res.status}${first?.message ? `: ${first.message.slice(0, 200)}` : '.'}`, res.status)
      }
      return body as T
    }
  }

  /** The org's Contact list views, for the admin to pick from. */
  async contactListViews(): Promise<{ id: string; name: string }[]> {
    const out: { id: string; name: string }[] = []
    let next: string | null = '/sobjects/Contact/listviews'
    while (next && out.length < 2000) {
      const r: { listviews?: { id: string; label: string }[]; nextRecordsUrl?: string | null } = await this.get(next)
      out.push(...(r.listviews ?? []).map((v) => ({ id: v.id, name: v.label })))
      next = r.nextRecordsUrl ?? null
    }
    return out.sort((a, b) => a.name.localeCompare(b.name))
  }

  /** The SOQL that a list view runs. */
  async listViewQuery(id: string): Promise<string> {
    const r = await this.get<{ query?: string }>(`/sobjects/Contact/listviews/${encodeURIComponent(id)}/describe`)
    if (!r.query) throw new SalesforceError('Salesforce didn’t describe that list view.')
    return r.query
  }

  /** The names of the Contact fields the run-as user can read. */
  async contactFields(): Promise<string[]> {
    const r = await this.get<{ fields?: { name: string }[] }>('/sobjects/Contact/describe')
    return (r.fields ?? []).map((f) => f.name)
  }

  /** Pages of a query (2,000 rows each), following nextRecordsUrl, up to `max` rows. */
  async *query(soql: string, max: number): AsyncGenerator<{ rows: Record<string, unknown>[]; total: number | null }> {
    let next: string | null = `/query?q=${encodeURIComponent(soql)}`
    let n = 0
    while (next && n < max) {
      const page: QueryPage = await this.get(next)
      const rows = page.records ?? []
      n += rows.length
      yield { rows, total: page.totalSize ?? null }
      next = page.done === false && page.nextRecordsUrl ? page.nextRecordsUrl : null
    }
  }
}
