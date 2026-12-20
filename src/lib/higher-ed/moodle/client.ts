// Moodle REST web services with a token the college's Moodle admin creates. Every call is a POST to
// <moodle>/webservice/rest/server.php (the token goes in the body, not the address). Cohort members come back as user
// IDs; their details are read 100 at a time with core_user_get_users_by_field, four calls at once, because Moodle
// works out each user's details one by one.

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { explain, formParams, wsError, type MoodleUser } from './map'

export class MoodleAuthError extends Error {}
export class MoodleError extends Error {}

const BATCH = 100
const PARALLEL = 4

export class MoodleSession {
  private checked = false
  constructor(private readonly site: { base: string; token: string }) {}

  private async call<T>(fn: string, params: Record<string, string | number | (string | number)[]> = {}): Promise<T> {
    if (!this.checked) {
      try {
        await assertPublicHttpUrl(`${this.site.base}/`)
      } catch (e) {
        throw new MoodleError(e instanceof UnsafeUrlError ? `That Moodle address can’t be used: ${e.message}` : 'That Moodle address can’t be used.')
      }
      this.checked = true
    }
    const body = new URLSearchParams([['wstoken', this.site.token], ['wsfunction', fn], ['moodlewsrestformat', 'json'], ...formParams(params)])
    const res = await fetch(`${this.site.base}/webservice/rest/server.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
      redirect: 'manual', // a redirect would carry the token elsewhere
      cache: 'no-store',
      signal: AbortSignal.timeout(90_000),
    }).catch(() => {
      throw new MoodleError('Moodle could not be reached. Check the address.')
    })
    if (res.status >= 300 && res.status < 400) throw new MoodleError('Moodle sent a redirect. Use the address you sign in to Moodle at.')
    if (res.status === 404) throw new MoodleError('Moodle has no web service at that address. Check the address, and that web services and REST are on.')
    if (res.status === 403) throw new MoodleError('Moodle’s web service refused the request. Check that REST is turned on under Manage protocols.')
    const text = await res.text()
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      throw new MoodleError(res.ok ? 'Moodle didn’t answer with JSON. Check the address, and that REST is turned on.' : `Moodle answered ${res.status}.`)
    }
    const err = wsError(json)
    if (err) {
      const x = explain(err)
      throw x.auth ? new MoodleAuthError(x.text) : new MoodleError(x.text)
    }
    if (!res.ok) throw new MoodleError(`Moodle answered ${res.status}.`)
    return json as T
  }

  /** Every cohort the token's user can see. */
  async cohorts(): Promise<{ id: string; name: string; idnumber: string }[]> {
    const rows = await this.call<{ id?: number; name?: string; idnumber?: string }[]>('core_cohort_get_cohorts')
    if (!Array.isArray(rows)) throw new MoodleError('Moodle didn’t answer with a list of cohorts.')
    return rows
      .filter((c) => c.id !== undefined)
      .map((c) => ({ id: String(c.id), name: String(c.name ?? `Cohort ${c.id}`).slice(0, 200), idnumber: String(c.idnumber ?? '') }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  async memberIds(cohortId: string): Promise<number[]> {
    const rows = await this.call<{ cohortid?: number; userids?: number[] }[]>('core_cohort_get_cohort_members', { cohortids: [cohortId] })
    const ids = Array.isArray(rows) ? rows[0]?.userids : undefined
    if (!Array.isArray(ids)) throw new MoodleError('Moodle didn’t answer with the cohort’s members.')
    return ids
  }

  /** The users' details, 100 a call. Users the token can't see (or deleted ones) are simply absent. */
  async users(ids: number[], deadline: number): Promise<MoodleUser[]> {
    const batches: number[][] = []
    for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH))
    const out: MoodleUser[] = []
    let next = 0
    const worker = async () => {
      while (next < batches.length) {
        if (Date.now() > deadline) throw new MoodleError('Moodle took too long to send the cohort’s users. Use a smaller cohort, or ask us to raise the limit.')
        const b = batches[next++]
        const rows = await this.call<MoodleUser[]>('core_user_get_users_by_field', { field: 'id', values: b })
        if (Array.isArray(rows)) out.push(...rows)
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, batches.length) }, worker))
    return out
  }
}
