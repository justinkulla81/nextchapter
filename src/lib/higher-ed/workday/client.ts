// Reading a Workday custom report web service (Reports-as-a-Service) with an Integration System User (HTTP Basic).
// The college's Workday admin creates the ISU (Create Integration System User, "Do Not Allow UI Sessions", password
// exempt from expiry), puts it in an integration security group with Get on the report's domains, shares the report
// with it, and copies the report's JSON address (Web Service > View URLs). No paging: each run reads the whole report
// (Workday caps a web service report at 2 GB).

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { reportRows } from './map'

export class WorkdayAuthError extends Error {}
export class WorkdayError extends Error {}

export type WorkdayLogin = { username: string; password: string }

const MAX_BYTES = 80 * 1024 * 1024
const TIMEOUT_MS = 180_000

async function get(url: string, login: WorkdayLogin): Promise<Response> {
  try {
    await assertPublicHttpUrl(url)
  } catch (e) {
    throw new WorkdayError(e instanceof UnsafeUrlError ? e.message : 'That Workday address can’t be reached.')
  }
  return fetch(url, {
    redirect: 'manual', // a redirect would carry the login elsewhere
    headers: { Authorization: `Basic ${Buffer.from(`${login.username}:${login.password}`).toString('base64')}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((e: unknown) => {
    throw new WorkdayError(e instanceof Error && e.name === 'TimeoutError' ? 'Workday took more than three minutes to run the report. Narrow it in Workday.' : 'Workday could not be reached.')
  })
}

/**
 * Runs the report. Workday guides disagree on the username form (the ISU's name, or name@tenant), so a name without
 * "@" that Workday refuses is tried once more as name@tenant; `username` says which one worked.
 */
export async function runReport(url: string, login: WorkdayLogin, tenant: string): Promise<{ rows: Record<string, string>[]; username: string }> {
  let res = await get(url, login)
  let username = login.username
  if (res.status === 401 && !login.username.includes('@')) {
    username = `${login.username}@${tenant}`
    res = await get(url, { ...login, username })
  }
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
    throw new WorkdayAuthError('Workday did not accept the Integration System User. Check the username and password, that the report is shared with it, and that its security group has Get on the report’s data.')
  }
  if (res.status === 404) throw new WorkdayError('Workday has no report at that address. Copy the JSON address again from the report’s Web Service menu.')
  if (res.status === 429) throw new WorkdayError('Workday is limiting requests right now. The next sync tries again.')
  if (!res.ok) throw new WorkdayError(`Workday answered ${res.status}. Check the report in Workday.`)
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new WorkdayError('The report is more than 80 MB. Remove columns or people in Workday.')
  const text = await res.text()
  if (text.length > MAX_BYTES) throw new WorkdayError('The report is more than 80 MB. Remove columns or people in Workday.')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new WorkdayError('Workday did not send JSON. Use the report’s JSON address (it ends in format=json).')
  }
  const rows = reportRows(body)
  if (!rows) throw new WorkdayError('Workday’s answer had no Report_Entry list. Check that the address is the report’s web service.')
  return { rows, username }
}
