// Running a public PeopleSoft query through Query Access Services REST (QAS_EXECUTEQRY_REST_GET) with a PeopleSoft
// user over HTTP Basic, as Integration Broker REST services take it. The college's admin makes the service operation
// active, gives the user the QAS Admin role (or a permission list with the operation) and query access to the query's
// records. One synchronous run reads the whole result; maxrows caps it.

import 'server-only'
import { assertPublicHttpUrl, UnsafeUrlError } from '@/lib/http/safe-fetch'
import { queryRows } from './map'

export class PeopleSoftAuthError extends Error {}
export class PeopleSoftError extends Error {}

export type PeopleSoftLogin = { username: string; password: string }

const MAX_BYTES = 120 * 1024 * 1024
const TIMEOUT_MS = 240_000

export async function runQuery(url: string, login: PeopleSoftLogin, maxRows: number): Promise<{ rows: Record<string, unknown>[]; numrows: number }> {
  const u = new URL(url)
  u.searchParams.set('maxrows', String(maxRows))
  try {
    await assertPublicHttpUrl(u.toString())
  } catch (e) {
    throw new PeopleSoftError(e instanceof UnsafeUrlError ? `That PeopleSoft address can’t be used: ${e.message}` : 'That PeopleSoft address can’t be used.')
  }
  const res = await fetch(u.toString(), {
    redirect: 'manual', // a redirect would carry the login elsewhere
    headers: { Authorization: `Basic ${Buffer.from(`${login.username}:${login.password}`).toString('base64')}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((e: unknown) => {
    throw new PeopleSoftError(e instanceof Error && e.name === 'TimeoutError' ? 'PeopleSoft took more than four minutes to run the query. Narrow it in Query Manager.' : 'PeopleSoft could not be reached. Check the address, and that your Integration Broker gateway is reachable from the internet.')
  })
  if (res.status === 401) throw new PeopleSoftAuthError('PeopleSoft didn’t accept the user. Check the username and password (PeopleSoft passwords can expire).')
  if (res.status === 403) throw new PeopleSoftError('The user can’t run this query. Give it the QAS Admin role (or the QAS_EXECUTEQRY_REST_GET service operation) and query access to the query’s records.')
  if (res.status === 404) throw new PeopleSoftError('PeopleSoft has no service at that address. Check the node name and that QAS_EXECUTEQRY_REST_GET is active.')
  if (res.status >= 300 && res.status < 400) throw new PeopleSoftError('PeopleSoft sent a redirect (often to its sign-in page). Use the Integration Broker gateway address.')
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new PeopleSoftError('The query’s result is more than 120 MB. Remove fields or people in Query Manager.')
  const body = await res.text()
  if (body.length > MAX_BYTES) throw new PeopleSoftError('The query’s result is more than 120 MB. Remove fields or people in Query Manager.')
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    throw new PeopleSoftError(res.ok ? 'PeopleSoft didn’t answer with JSON. Check the address.' : `PeopleSoft answered ${res.status}.`)
  }
  const r = queryRows(json)
  if ('error' in r) throw new PeopleSoftError(r.error)
  if (!res.ok) throw new PeopleSoftError(`PeopleSoft answered ${res.status}.`)
  return r
}
