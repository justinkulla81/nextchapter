// Talking to a college's Slate database (Technolutions). Slate has no OAuth or app marketplace: the college's Slate
// admin makes a service account (Database > Users & Access, user type Service Account), publishes a query as a web
// service, and optionally makes a source format that takes uploads. NextChapter calls those addresses with the service
// account's login (HTTP Basic). Addresses are on the college's own host (apply.<school>.edu, <name>.technolutions.net).
//
// Limits Slate documents: web services get 300 requests and 300 seconds of processing per 5 minutes per database;
// uploads 50 posts per 5 minutes, processed within about 15 minutes when the source format and its remap are Active.
// https://knowledge.technolutions.net/docs/exporting-data-with-web-services.md
// https://knowledge.technolutions.net/docs/importing-data-with-web-services.md

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { queryRows } from './map'

/** Slate refused the login (401/403), or sent us to its sign-in page: the admin must fix the account. */
export class SlateAuthError extends Error {}
export class SlateError extends Error {}

export type SlateLogin = { username: string; password: string }

/** A large roster query is one response; cap what we will read so one bad query can't fill memory. */
const MAX_BYTES = 60 * 1024 * 1024
const TIMEOUT_MS = 120_000

async function call(url: string, login: SlateLogin, init: { method?: 'GET' | 'POST'; body?: string } = {}): Promise<Response> {
  try {
    await assertPublicHttpUrl(url)
  } catch (e) {
    throw new SlateError(e instanceof UnsafeUrlError ? e.message : 'That Slate address can’t be reached.')
  }
  const auth = Buffer.from(`${login.username}:${login.password}`).toString('base64')
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    // Never follow a redirect: it would carry the login to another address, and Slate only redirects to its sign-in page.
    redirect: 'manual',
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((e: unknown) => {
    throw new SlateError(e instanceof Error && e.name === 'TimeoutError' ? 'Slate took more than two minutes to answer.' : 'Slate could not be reached.')
  })
  if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
    throw new SlateAuthError('Slate did not accept the service account. Check the username and password, and that the account is a grantee on the query.')
  }
  if (res.status === 429) throw new SlateError('Slate is limiting requests right now. The next sync tries again.')
  if (!res.ok) throw new SlateError(`Slate answered ${res.status}. Check the address in Slate.`)
  return res
}

/** Runs a query web service and returns its rows (keys normalized like CSV headers). */
export async function runQuery(url: string, login: SlateLogin): Promise<Record<string, unknown>[]> {
  const res = await call(url, login)
  const len = Number(res.headers.get('content-length') ?? 0)
  if (len > MAX_BYTES) throw new SlateError('The query returns more than 60 MB. Narrow it in Slate (fewer columns or people).')
  const text = await res.text()
  if (text.length > MAX_BYTES) throw new SlateError('The query returns more than 60 MB. Narrow it in Slate (fewer columns or people).')
  if (/^\s*</.test(text)) throw new SlateAuthError('Slate sent a web page instead of data: the service account was not accepted.')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new SlateError('Slate did not send JSON. In Slate, check the query’s web service output.')
  }
  const rows = queryRows(body)
  if (!rows) throw new SlateError('Slate’s answer had no rows list. Check that the address is the query’s web service.')
  return rows
}

/** Posts one batch of rows to a source format: { "row": [ ... ] }, as Slate's JSON layout expects. */
export async function uploadRows(url: string, login: SlateLogin, rows: Record<string, string>[]): Promise<void> {
  await call(url, login, { method: 'POST', body: JSON.stringify({ row: rows }) })
}
