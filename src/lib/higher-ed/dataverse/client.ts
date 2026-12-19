// Microsoft Dataverse Web API with server-to-server OAuth (client credentials), for CRMs on Dynamics 365 such as
// Anthology Reach and Raise. The college registers an app in its Microsoft Entra ID (a client secret), adds it to the
// environment as an Application User (Power Platform admin center > Environments > Settings > Users + permissions >
// Application users) with a security role that can read contacts and views. Hosts are Microsoft's only.
// https://learn.microsoft.com/power-apps/developer/data-platform/use-single-tenant-server-server-authentication

import 'server-only'

export class DataverseAuthError extends Error {}
export class DataverseError extends Error {}

export type DataverseLogin = { envUrl: string; tenantId: string; clientId: string; clientSecret: string }

const TIMEOUT_MS = 120_000
const API = '/api/data/v9.2'

export class DataverseSession {
  private token: string | null = null
  private expires = 0
  constructor(private readonly l: DataverseLogin) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(this.l.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.l.clientId, client_secret: this.l.clientSecret, scope: `${this.l.envUrl}/.default` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new DataverseError('Microsoft sign-in could not be reached.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
    if (!res.ok || !body.access_token) {
      const why = (body.error_description ?? '').split('\n')[0].replace(/^AADSTS\d+:\s*/, '')
      throw new DataverseAuthError(`Microsoft didn’t accept the app’s credentials${why ? `: ${why.slice(0, 200)}` : '.'} Check the tenant ID, client ID and secret (secrets expire).`)
    }
    this.token = body.access_token
    this.expires = Date.now() + (body.expires_in ?? 3600) * 1000
    return this.token
  }

  /** GET an absolute Dataverse URL (a nextLink) or a path under /api/data/v9.2. */
  async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${this.l.envUrl}${API}${pathOrUrl}`
    // nextLinks must stay on the environment: never send the token anywhere else.
    if (!url.startsWith(`${this.l.envUrl}/`)) throw new DataverseError('Dataverse sent a next page on another host.')
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        redirect: 'manual',
        headers: {
          Authorization: `Bearer ${await this.auth()}`,
          Accept: 'application/json',
          'OData-MaxVersion': '4.0',
          'OData-Version': '4.0',
          Prefer: 'odata.maxpagesize=5000, odata.include-annotations="OData.Community.Display.V1.FormattedValue"',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => {
        throw new DataverseError('Dataverse could not be reached.')
      })
      if (res.status === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get('retry-after')) || 5, 30) * 1000))
        continue
      }
      if (res.status === 401) throw new DataverseAuthError('Dataverse didn’t accept the app. Check that it is an Application User in this environment.')
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
      if (res.status === 403) throw new DataverseError(`The Application User can’t read this. Give its security role read access to contacts and views.${body?.error?.message ? ` (${body.error.message.slice(0, 160)})` : ''}`)
      if (!res.ok) throw new DataverseError(`Dataverse answered ${res.status}${body?.error?.message ? `: ${body.error.message.slice(0, 200)}` : '.'}`)
      return body as T
    }
  }

  /** The environment's public contact views (system views), for the admin to pick from. */
  async contactViews(): Promise<{ id: string; name: string }[]> {
    const r = await this.get<{ value: { savedqueryid: string; name: string }[] }>(`/savedqueries?$select=savedqueryid,name&$filter=returnedtypecode eq 'contact' and querytype eq 0 and statecode eq 0&$orderby=name`)
    return (r.value ?? []).map((v) => ({ id: v.savedqueryid, name: v.name }))
  }

  /** Pages of a saved contact view, following nextLink, up to `max` rows. */
  async *viewPages(viewId: string, max: number): AsyncGenerator<Record<string, unknown>[]> {
    let next: string | null = `/contacts?savedQuery=${encodeURIComponent(viewId)}`
    let n = 0
    while (next && n < max) {
      const page: { value?: Record<string, unknown>[]; '@odata.nextLink'?: string } = await this.get(next)
      const rows = page.value ?? []
      n += rows.length
      yield rows
      next = page['@odata.nextLink'] ?? null
    }
  }
}
