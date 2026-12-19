// Calls to Encompass Web Services 2.1 GeneralQuery (SOAP over HTTPS). Fixed hosts, so no address from the college is
// ever fetched. Encompass allows one request at a time per site and 150 a minute, and spends at most 90 seconds on one;
// calls here run one after another with a 3-minute wait, as its documentation recommends.

import 'server-only'
import { columnList, envelope, NS, readColumns, readMembers, type ColumnMap, type Member, type SoapAnswer } from './map'

export const REGIONS = { US: 'api.imodules.com', CA: 'apica.imodules.com', AU: 'apiau.imodules.com' } as const
export type Region = keyof typeof REGIONS
export const isRegion = (v: unknown): v is Region => typeof v === 'string' && v in REGIONS

export class EncompassAuthError extends Error {}
export class EncompassError extends Error {}

export type EncompassLogin = { region: Region; login: string; password: string }

const TIMEOUT_MS = 180_000

async function call(l: EncompassLogin, method: string, params: Record<string, string>): Promise<string> {
  const res = await fetch(`https://${REGIONS[l.region]}/ws/21/GeneralQuery.asmx`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${NS}${method}"` },
    body: envelope(method, { login: l.login, password: l.password, ...params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((e: unknown) => {
    throw new EncompassError(e instanceof Error && e.name === 'TimeoutError' ? 'Encompass took more than three minutes to answer.' : 'Encompass could not be reached.')
  })
  if (res.status === 401 || res.status === 403) throw new EncompassAuthError('Encompass did not accept the web services login.')
  const text = await res.text()
  // ASMX answers a SOAP fault with 500 and a body; read it below.
  if (!res.ok && !text.includes('faultstring') && !text.includes('<Error')) throw new EncompassError(`Encompass answered ${res.status}.`)
  return text
}

function unwrap<T>(a: SoapAnswer<T>): T {
  if (a.ok) return a.value
  if (/login|password|credential|authent|unauthori/i.test(a.message)) throw new EncompassAuthError(`Encompass did not accept the web services login: ${a.message}`)
  throw new EncompassError(`Encompass: ${a.message}`)
}

export async function allColumns(l: EncompassLogin): Promise<string[]> {
  return unwrap(readColumns(await call(l, 'GetAllColumns', {})))
}

/** Members changed in [from, to] (Central time strings), with the chosen columns. */
export async function membersChangedDuring(l: EncompassLogin, from: string, to: string, map: ColumnMap): Promise<Member[]> {
  return unwrap(readMembers(await call(l, 'GetMembersChangedDuring', { changedFrom: from, changedTo: to, columns: columnList(map).join(','), changedColumns: '' })))
}
