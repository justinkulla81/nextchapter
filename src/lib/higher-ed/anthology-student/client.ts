// Anthology Student OData with an application key. The college's admin creates the key in Anthology Student (New, a
// calling application name, an expiry date at most two years out); the key is tied to a staff member that needs the
// Common.Student.Get and Common.Student.Query operations. Every request goes to the college's own Anthology host.
//   GET <root>/ds/odata/Students?$filter=&$select=&$top=&$skip=   Authorization: ApplicationKey <key>

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'

export class AnthologyStudentAuthError extends Error {}
export class AnthologyStudentError extends Error {}

const TIMEOUT_MS = 120_000
const PAGE = 500

type ODataPage = { value?: Record<string, unknown>[]; '@odata.nextLink'?: string; '@odata.count'?: number }

export class AnthologyStudentSession {
  private checked = false
  constructor(private readonly l: { root: string; key: string }) {}

  private async getUrl(url: string): Promise<ODataPage> {
    if (!this.checked) {
      try {
        await assertPublicHttpUrl(this.l.root)
      } catch (e) {
        throw new AnthologyStudentError(e instanceof UnsafeUrlError ? `The Anthology address can’t be used: ${e.message}` : 'The Anthology address can’t be used.')
      }
      this.checked = true
    }
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { Authorization: `ApplicationKey ${this.l.key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      throw new AnthologyStudentError('Anthology Student could not be reached. Check the address.')
    })
    if (res.status === 401) throw new AnthologyStudentAuthError('Anthology Student didn’t accept the application key. Keys expire (two years at most): create a new one and enter it here.')
    if (res.status === 403) throw new AnthologyStudentError('The key’s staff member can’t read students. Give it the Common.Student.Get and Common.Student.Query operations.')
    if (res.status >= 300 && res.status < 400) throw new AnthologyStudentError('Anthology Student sent a redirect. Enter the API root address exactly as Anthology gave it.')
    const body = (await res.json().catch(() => null)) as (ODataPage & { error?: { message?: string } }) | null
    if (!res.ok) {
      const why = body?.error?.message ?? ''
      throw new AnthologyStudentError(`Anthology Student answered ${res.status}${why ? `: ${why.slice(0, 200)}` : '.'}${res.status === 400 ? ' Check the filter.' : ''}`)
    }
    if (!body || !Array.isArray(body.value)) throw new AnthologyStudentError('Anthology Student didn’t answer with OData. Check the address.')
    return body
  }

  private url(params: Record<string, string>) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== ''))
    return `${this.l.root}/ds/odata/Students?${q.toString().replace(/%24/g, '$')}`
  }

  /** One student the filter returns, to match fields on (null when the filter returns nobody). */
  async sample(filter: string): Promise<Record<string, unknown> | null> {
    const page = await this.getUrl(this.url({ $filter: filter, $top: '1' }))
    return page.value?.[0] ?? null
  }

  /** Pages of students, following @odata.nextLink on the same host or $skip, up to `max` rows. */
  async *pages(filter: string, select: string, max: number): AsyncGenerator<Record<string, unknown>[]> {
    const origin = new URL(this.l.root).origin
    let skip = 0
    let url: string | null = this.url({ $filter: filter, $select: select, $orderby: 'Id', $top: String(PAGE), $skip: '0' })
    let n = 0
    while (url && n < max) {
      const page: ODataPage = await this.getUrl(url)
      const rows = page.value ?? []
      n += rows.length
      yield rows
      const next = page['@odata.nextLink']
      if (next) {
        const u: URL = new URL(next, url)
        if (u.origin !== origin) throw new AnthologyStudentError('Anthology Student pointed the next page at another host.')
        url = u.toString()
      } else if (rows.length === PAGE) {
        skip += PAGE
        url = this.url({ $filter: filter, $select: select, $orderby: 'Id', $top: String(PAGE), $skip: String(skip) })
      } else url = null
    }
  }
}
