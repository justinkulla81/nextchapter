// Ellucian Ethos Integration: the API gateway in front of a college's Banner or Colleague. The college creates an
// application in its own Ethos tenant (Applications > Create New App, "Configure REST API proxy", its Banner or
// Colleague API as the source, Read granted on the resources below) and gives NextChapter the app's API key.
//
//   POST https://integrate.elluciancloud.<region>/auth          Authorization: Bearer <api key>  ->  a JWT, as text
//   GET  https://integrate.elluciancloud.<region>/api/<resource>?offset=&limit=   Authorization: Bearer <jwt>
//
// Pages: x-total-count says how many rows, x-max-page-size the largest page the tenant serves (500 when absent).
// Sources: github.com/ellucian-developer/integration-sdk-java (EthosClient, EthosProxyClient, EthosIntegrationUrls).

import 'server-only'

export const REGIONS = { US: 'com', CA: 'ca', EU: 'ie', AU: 'com.au' } as const
export type Region = keyof typeof REGIONS

export const isRegion = (v: unknown): v is Region => typeof v === 'string' && v in REGIONS
const base = (region: Region) => `https://integrate.elluciancloud.${REGIONS[region]}`

/** Ethos refused the API key: it was removed or regenerated in the college's tenant. */
export class EthosAuthError extends Error {}
export class EthosError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

/** Resource -> media type. Persons is pinned to v12 (names, emails, roles, credentials, privacyStatus). */
export const MEDIA: Record<string, string> = {
  persons: 'application/vnd.hedtech.integration.v12+json',
  'student-academic-credentials': 'application/vnd.hedtech.integration.v1.0.0+json',
  'academic-credentials': 'application/json',
  'academic-disciplines': 'application/json',
  contributions: 'application/json',
}

const TIMEOUT_MS = 60_000

/** A gateway session: one token, renewed when it is about to run out (asked for 60 minutes). */
export class EthosSession {
  private token: string | null = null
  private expires = 0
  constructor(
    private readonly region: Region,
    private readonly apiKey: string,
  ) {}

  private async auth(): Promise<string> {
    if (this.token && Date.now() < this.expires - 60_000) return this.token
    const res = await fetch(`${base(this.region)}/auth?expirationMinutes=60`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, Accept: 'text/plain' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new EthosError('Ellucian Ethos could not be reached.')
    })
    if (res.status === 401 || res.status === 403) throw new EthosAuthError('Ellucian Ethos did not accept the API key. It may have been regenerated or the application removed.')
    if (!res.ok) throw new EthosError(`Ellucian Ethos answered ${res.status} when signing in.`, res.status)
    this.token = (await res.text()).trim()
    this.expires = Date.now() + 60 * 60_000
    return this.token
  }

  /** One page of a resource. Retries a 429 up to three times, waiting Retry-After (or 5 s). */
  async page<T>(resource: string, opts: { offset: number; limit: number; params?: Record<string, string> }): Promise<{ rows: T[]; total: number | null; maxPage: number }> {
    const q = new URLSearchParams({ offset: String(opts.offset), limit: String(opts.limit), ...(opts.params ?? {}) })
    for (let attempt = 0; ; attempt++) {
      const token = await this.auth()
      const res = await fetch(`${base(this.region)}/api/${resource}?${q}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: MEDIA[resource] ?? 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => {
        throw new EthosError(`Ellucian Ethos did not answer for ${resource}.`)
      })
      if (res.status === 401 && attempt === 0) {
        this.token = null // the token ran out early; get a new one once
        continue
      }
      if (res.status === 429 && attempt < 3) {
        const wait = Math.min(Number(res.headers.get('retry-after')) || 5, 30)
        await new Promise((r) => setTimeout(r, wait * 1000))
        continue
      }
      if (res.status === 401) throw new EthosAuthError('Ellucian Ethos did not accept the API key.')
      if (res.status === 403) throw new EthosError(`The Ethos application isn’t allowed to read ${resource}. In Ethos Integration, grant it Read on ${resource}.`, 403)
      if (res.status === 404) throw new EthosError(`Ethos has no ${resource} for this application. Check that its source is your Banner or Colleague API and that ${resource} is an owned resource there.`, 404)
      if (!res.ok) throw new EthosError(`Ellucian Ethos answered ${res.status} for ${resource}.`, res.status)
      const body = (await res.json().catch(() => null)) as unknown
      if (!Array.isArray(body)) throw new EthosError(`Ellucian Ethos sent something other than a list for ${resource}.`)
      const total = res.headers.get('x-total-count')
      return { rows: body as T[], total: total ? Number(total) : null, maxPage: Number(res.headers.get('x-max-page-size')) || 500 }
    }
  }

  /** Every row of a small lookup resource (programs, disciplines), up to a bound. */
  async all<T>(resource: string, max = 20_000): Promise<T[]> {
    const out: T[] = []
    let offset = 0
    let limit = 500
    while (out.length < max) {
      const p = await this.page<T>(resource, { offset, limit })
      out.push(...p.rows)
      limit = Math.min(limit, p.maxPage)
      if (!p.rows.length || p.rows.length < limit || (p.total !== null && out.length >= p.total)) break
      offset += p.rows.length
    }
    return out
  }
}
