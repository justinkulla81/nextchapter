// Microsoft Dataverse Web API, for CRMs on Dynamics 365: Anthology Reach and Raise, and Ellucian CRM Recruit. Two
// sign-ins. Entra (Dynamics 365 online): server-to-server OAuth (client credentials). The college registers an app in its Microsoft Entra ID (a client secret), adds it to the
// environment as an Application User (Power Platform admin center > Environments > Settings > Users + permissions >
// Application users) with a security role that can read contacts and views. Hosts are Microsoft's only.
// https://learn.microsoft.com/power-apps/developer/data-platform/use-single-tenant-server-server-authentication
// ADFS (Recruit hosted by Ellucian): an ADADMIN service or API account that Ellucian issues, signed in through
// Ellucian's ADFS (adfs4produs01.elluciancloud.com) with the OAuth password grant for the CRM as the resource. The
// environment's host is the college's own CRM root URL, so it is checked to be public before any request.

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'

export class DataverseAuthError extends Error {}
export class DataverseError extends Error {}

export type DataverseLogin =
  | { kind?: 'entra'; envUrl: string; tenantId: string; clientId: string; clientSecret: string }
  | { kind: 'adfs'; envUrl: string; adfsHost: string; clientId: string; username: string; password: string }

export type ViewTable = 'contact' | 'opportunity'
const ENTITY_SETS: Record<ViewTable, string> = { contact: 'contacts', opportunity: 'opportunities' }

const TIMEOUT_MS = 120_000
// v9.0 is served by Dynamics 365 online and by the on-premises v9 that hosted Recruit runs.
const API_ONLINE = '/api/data/v9.2'
const API_ADFS = '/api/data/v9.0'

export class DataverseSession {
  private token: string | null = null
  private expires = 0
  private checkedHost = false
  constructor(private readonly l: DataverseLogin) {}

  private get api() {
    return this.l.kind === 'adfs' ? API_ADFS : API_ONLINE
  }

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    if (this.l.kind === 'adfs') return this.adfsAuth(this.l)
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

  private async adfsAuth(l: Extract<DataverseLogin, { kind: 'adfs' }>): Promise<string> {
    if (!this.checkedHost) {
      try {
        await assertPublicHttpUrl(l.envUrl)
      } catch (e) {
        throw new DataverseError(e instanceof UnsafeUrlError ? `The CRM address can’t be used: ${e.message}` : 'The CRM address can’t be used.')
      }
      this.checkedHost = true
    }
    const res = await fetch(`https://${l.adfsHost}/adfs/oauth2/token`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'password', client_id: l.clientId, username: l.username, password: l.password, resource: `${l.envUrl}/` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new DataverseError('Ellucian’s sign-in (ADFS) could not be reached.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string }
    if (!res.ok || !body.access_token) {
      const why = (body.error_description ?? '').split('\n')[0].replace(/^MSIS\d+:\s*/, '')
      throw new DataverseAuthError(`Ellucian’s sign-in didn’t accept the service account${why ? `: ${why.slice(0, 200)}` : '.'} Check the username (ADADMIN\\svc_… or api_…), password and client ID; service account passwords expire.`)
    }
    this.token = body.access_token
    this.expires = Date.now() + (body.expires_in ?? 3600) * 1000
    return this.token
  }

  /** GET an absolute Dataverse URL (a nextLink) or a path under the Web API. */
  async get<T>(pathOrUrl: string): Promise<T> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${this.l.envUrl}${this.api}${pathOrUrl}`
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
      if (res.status === 401) throw new DataverseAuthError(this.l.kind === 'adfs' ? 'The CRM didn’t accept the service account. Check that it has a user and a security role in Recruit.' : 'Dataverse didn’t accept the app. Check that it is an Application User in this environment.')
      if (res.status >= 300 && res.status < 400) throw new DataverseError('The CRM sent a redirect. Enter its root address exactly as Recruit shows it (Settings > Customizations > Developer Resources).')
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
      if (res.status === 403) throw new DataverseError(`The Application User can’t read this. Give its security role read access to contacts and views.${body?.error?.message ? ` (${body.error.message.slice(0, 160)})` : ''}`)
      if (!res.ok) throw new DataverseError(`Dataverse answered ${res.status}${body?.error?.message ? `: ${body.error.message.slice(0, 200)}` : '.'}`)
      return body as T
    }
  }

  /** The environment's public views (system views) of one table, for the admin to pick from. */
  async views(table: ViewTable = 'contact'): Promise<{ id: string; name: string }[]> {
    const r = await this.get<{ value: { savedqueryid: string; name: string }[] }>(`/savedqueries?$select=savedqueryid,name&$filter=returnedtypecode eq '${table}' and querytype eq 0 and statecode eq 0&$orderby=name`)
    return (r.value ?? []).map((v) => ({ id: v.savedqueryid, name: v.name }))
  }

  async contactViews(): Promise<{ id: string; name: string }[]> {
    return this.views('contact')
  }

  /** Pages of a saved view, following nextLink, up to `max` rows. */
  async *viewPages(viewId: string, max: number, table: ViewTable = 'contact'): AsyncGenerator<Record<string, unknown>[]> {
    let next: string | null = `/${ENTITY_SETS[table]}?savedQuery=${encodeURIComponent(viewId)}`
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
