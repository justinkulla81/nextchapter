import 'server-only'
import type { BoardDomain } from './board-domain'

// Vercel's API for an organization's board address: add the hostname to our project, and check whether its DNS points at us. Fail-soft:
// every call returns a status and a plain-words error, never throws, and works without the Vercel variables (it says they are missing).
// The token is read from the environment and sent only in the Authorization header; it is never logged or returned.
// `fetchImpl` is for tests (src/test/board-domain.test.ts); nothing else passes one.

type Fetch = typeof fetch
type Env = { token?: string; projectId?: string; teamId?: string }

const API = 'https://api.vercel.com'

function env(): Env {
  return { token: process.env.VERCEL_TOKEN, projectId: process.env.VERCEL_PROJECT_ID, teamId: process.env.VERCEL_ORG_ID }
}

export type VercelDomainResult = Pick<BoardDomain, 'status' | 'cnameTarget' | 'txt' | 'error'> & { verified: boolean }

async function call(f: Fetch, e: Env, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const sep = path.includes('?') ? '&' : '?'
  const url = `${API}${path}${e.teamId ? `${sep}teamId=${encodeURIComponent(e.teamId)}` : ''}`
  try {
    const res = await f(url, {
      method,
      headers: { Authorization: `Bearer ${e.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: res.ok, status: res.status, json }
  } catch {
    return { ok: false, status: 0, json: { error: { message: 'Vercel did not answer' } } }
  }
}

const errMessage = (json: Record<string, unknown>) => {
  const e = json.error as { message?: string; code?: string } | undefined
  return e?.message ?? e?.code ?? 'Vercel refused the request'
}

function txtOf(json: Record<string, unknown>): BoardDomain['txt'] {
  const v = (json.verification as { type?: string; domain?: string; value?: string }[] | undefined)?.find((x) => x.type === 'TXT')
  return v?.domain && v.value ? { name: v.domain, value: v.value } : null
}

/** The host's DNS as Vercel sees it, and the CNAME target it recommends for this project. */
async function dnsConfig(f: Fetch, e: Env, host: string): Promise<{ misconfigured: boolean | null; cnameTarget: string | null }> {
  const r = await call(f, e, 'GET', `/v6/domains/${encodeURIComponent(host)}/config`)
  if (!r.ok) return { misconfigured: null, cnameTarget: null }
  const rec = (r.json.recommendedCNAME as { rank?: number; value?: string }[] | undefined)?.slice().sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9))[0]?.value
  return { misconfigured: typeof r.json.misconfigured === 'boolean' ? r.json.misconfigured : null, cnameTarget: rec ? rec.replace(/\.$/, '') : null }
}

function missing(e: Env): VercelDomainResult | null {
  if (e.token && e.projectId) return null
  return { status: 'error', verified: false, error: 'The Vercel variables (VERCEL_TOKEN, VERCEL_PROJECT_ID) are not set on this deployment.' }
}

/** Where a host stands now: verified on the project and its DNS pointing at us, or what is still missing. */
export async function checkBoardDomain(host: string, fetchImpl: Fetch = fetch, e: Env = env()): Promise<VercelDomainResult> {
  const miss = missing(e)
  if (miss) return miss
  const r = await call(fetchImpl, e, 'GET', `/v9/projects/${encodeURIComponent(e.projectId!)}/domains/${encodeURIComponent(host)}`)
  if (r.status === 404) return { status: 'requested', verified: false, error: 'The address is not on NextChapter’s project yet.' }
  if (!r.ok) return { status: 'error', verified: false, error: errMessage(r.json) }
  let verified = r.json.verified === true
  let txt = txtOf(r.json)
  if (!verified && txt) {
    // Ownership needs a TXT record (the domain is on another Vercel account): ask Vercel to look again.
    const v = await call(fetchImpl, e, 'POST', `/v9/projects/${encodeURIComponent(e.projectId!)}/domains/${encodeURIComponent(host)}/verify`)
    if (v.ok && v.json.verified === true) {
      verified = true
      txt = null
    }
  }
  const dns = await dnsConfig(fetchImpl, e, host)
  const live = verified && dns.misconfigured === false
  return { status: live ? 'verified' : 'pending_dns', verified: live, cnameTarget: dns.cnameTarget, txt, error: null }
}

/** Add a host to our Vercel project (an admin's click), then report where it stands. Adding a host that is already there is fine. */
export async function addBoardDomain(host: string, fetchImpl: Fetch = fetch, e: Env = env()): Promise<VercelDomainResult> {
  const miss = missing(e)
  if (miss) return miss
  const r = await call(fetchImpl, e, 'POST', `/v10/projects/${encodeURIComponent(e.projectId!)}/domains`, { name: host })
  const code = (r.json.error as { code?: string } | undefined)?.code
  if (!r.ok && code !== 'domain_already_exists' && code !== 'domain_already_in_use_by_project') {
    return { status: 'error', verified: false, error: errMessage(r.json) }
  }
  return checkBoardDomain(host, fetchImpl, e)
}
