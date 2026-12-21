// The Hivebrite Admin API with the college's own Service App (client credentials). Requests go only to Hivebrite's
// zone hosts (auth.<zone>.hivebrite.com and api.<zone>.hivebrite.com).

import 'server-only'
import { apiBase, authUrl, usersPath, type HivebriteUser, type HivebriteZone } from './map'

export class HivebriteAuthError extends Error {}
export class HivebriteError extends Error {}

export type HivebriteLogin = { zone: HivebriteZone; clientId: string; clientSecret: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// Full-profile lists allow 100 calls a minute, shared with the community's other integrations: stay well under.
const MIN_GAP_MS = 900

export class HivebriteSession {
  private token: string | null = null
  private expires = 0
  private last = 0
  constructor(private readonly l: HivebriteLogin) {}

  private async auth(force = false): Promise<string> {
    if (!force && this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(authUrl(this.l.zone), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${this.l.clientId}:${this.l.clientSecret}`).toString('base64')}` },
      body: new URLSearchParams({ grant_type: 'client_credentials', audience: 'partner' }),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new HivebriteError('Hivebrite sign-in could not be reached.')
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
    if (!res.ok || !body.access_token) {
      throw new HivebriteAuthError(`Hivebrite didn’t accept the Service App${body.error_description ? ` (${body.error_description.slice(0, 160)})` : ''}. Check the client ID and secret, and that you picked your community’s region.`)
    }
    this.token = body.access_token
    this.expires = Date.now() + (body.expires_in ?? 3600) * 1000
    return this.token
  }

  private async get(path: string): Promise<Response> {
    let renewed = false
    for (let attempt = 0; ; attempt++) {
      const wait = this.last + MIN_GAP_MS - Date.now()
      if (wait > 0) await sleep(wait)
      this.last = Date.now()
      const res = await fetch(`${apiBase(this.l.zone)}${path}`, {
        headers: { Authorization: `Bearer ${await this.auth()}`, Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(90_000),
      }).catch(() => {
        throw new HivebriteError('Hivebrite could not be reached.')
      })
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await sleep(Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt, 60) * 1000)
        continue
      }
      if (res.status === 401 && !renewed) {
        renewed = true
        await this.auth(true)
        continue
      }
      if (res.status === 401) throw new HivebriteAuthError('Hivebrite refused the Service App’s token. Check the app still exists in the Back Office.')
      if (res.status === 403) {
        throw new HivebriteError('The Service App can’t list users. The admin who owns it needs the user management permission, and the community needs API access on its plan.')
      }
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { message?: string; error?: string }
        const msg = b.message ?? b.error
        throw new HivebriteError(`Hivebrite answered ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ''}.`)
      }
      return res
    }
  }

  /** One page of full profiles, and the community's total when Hivebrite sends it. */
  async page(page: number, since: Date | null): Promise<{ users: HivebriteUser[]; total: number | null }> {
    const res = await this.get(usersPath(page, since))
    const body = (await res.json().catch(() => ({}))) as { users?: HivebriteUser[] }
    const total = Number(res.headers.get('x-total'))
    return { users: Array.isArray(body.users) ? body.users : [], total: Number.isFinite(total) && res.headers.get('x-total') !== null ? total : null }
  }
}
