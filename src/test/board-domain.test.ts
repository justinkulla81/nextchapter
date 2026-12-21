import { describe, expect, it, vi } from 'vitest'
import { cleanBoardHost, dnsRecordFor, isBoardHost, readBoardDomain, readableAccent, showCredit } from '@/lib/regions/board-domain'
import { addBoardDomain, checkBoardDomain } from '@/lib/regions/board-domain-vercel'
import { regionForOrg } from '@/lib/regions/region-org'

describe('board hosts', () => {
  it('never treats our own hosts as an organization board', () => {
    for (const h of ['launchyournextchapter.com', 'www.launchyournextchapter.com', 'admin.launchyournextchapter.com', 'workforce.launchyournextchapter.com', 'cmu.launchyournextchapter.com', 'nextchapter-drab.vercel.app', 'noexperienceneeded.ai', 'www.noexperienceneeded.ai', 'localhost:3000', '127.0.0.1:3000', '10.0.0.5', '', 'intranet'])
      expect(isBoardHost(h), h).toBe(false)
  })
  it('treats an organization subdomain as a board host', () => {
    expect(isBoardHost('jobs.liveinlou.com')).toBe(true)
    expect(isBoardHost('JOBS.LiveInLou.com:443')).toBe(true)
  })
})

describe('cleanBoardHost', () => {
  it('keeps a subdomain and drops scheme, path and port', () => {
    expect(cleanBoardHost(' https://Jobs.LiveInLou.com/board?x=1 ')).toEqual({ host: 'jobs.liveinlou.com' })
    expect(cleanBoardHost('careers.example.org:8080')).toEqual({ host: 'careers.example.org' })
  })
  it('refuses a bare domain, our hosts and junk', () => {
    for (const v of ['liveinlou.com', 'jobs.launchyournextchapter.com', 'x.vercel.app', '', 'jobs..com', '-a.b.com', 'jobs.example.c0m']) expect('error' in cleanBoardHost(v), v).toBe(true)
  })
})

describe('the setting', () => {
  it('reads a stored domain and falls back to requested for an unknown status', () => {
    expect(readBoardDomain({ boardDomain: { host: 'jobs.a.com', status: 'weird', requestedAt: 'x' } })?.status).toBe('requested')
    expect(readBoardDomain({ graceDays: 60 })).toBeNull()
    expect(readBoardDomain(null)).toBeNull()
  })
  it('shows the CNAME for the subdomain, preferring the target Vercel recommends', () => {
    expect(dnsRecordFor({ host: 'jobs.liveinlou.com' })).toEqual({ type: 'CNAME', name: 'jobs', value: 'cname.vercel-dns.com' })
    expect(dnsRecordFor({ host: 'jobs.hr.example.com', cnameTarget: 'abc.vercel-dns-017.com' })).toEqual({ type: 'CNAME', name: 'jobs.hr', value: 'abc.vercel-dns-017.com' })
  })
  it('keeps the credit on the free plan only', () => {
    expect(showCredit('FREE')).toBe(true)
    expect(showCredit('PAID')).toBe(false)
    expect(showCredit(null)).toBe(false)
  })
  it('uses the accent only when white text on it is readable', () => {
    expect(readableAccent('#1f5f8b')).toBe('#1f5f8b')
    expect(readableAccent('#f2c94c')).toBeNull()
    expect(readableAccent('blue')).toBeNull()
  })
  it('finds the region from the setting or the home town', () => {
    expect(regionForOrg({ local: { anchorCity: 'Louisville', anchorState: 'KY' } })?.slug).toBe('louisville-ky')
    expect(regionForOrg({ regionBoard: 'louisville-ky' })?.slug).toBe('louisville-ky')
    expect(regionForOrg({ local: { anchorCity: 'Dallas', anchorState: 'TX' } })).toBeNull()
    expect(regionForOrg({})).toBeNull()
  })
})

// The Vercel calls with a mock fetch: nothing reaches Vercel.
type Reply = { status: number; body: unknown }
function mockFetch(routes: Record<string, Reply>) {
  const calls: { url: string; method: string; auth: string | null }[] = []
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    const method = init?.method ?? 'GET'
    calls.push({ url: u, method, auth: new Headers(init?.headers).get('authorization') })
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === method && u.includes(p)
    })
    const r = key ? routes[key] : { status: 404, body: { error: { code: 'not_found' } } }
    return new Response(JSON.stringify(r.body), { status: r.status })
  })
  return { f: f as unknown as typeof fetch, calls }
}
const ENV = { token: 'test-token', projectId: 'prj_1', teamId: 'team_1' }

describe('Vercel domain calls', () => {
  it('adds the host, then reports pending DNS with the recommended CNAME', async () => {
    const { f, calls } = mockFetch({
      'POST /v10/projects/prj_1/domains': { status: 200, body: { name: 'jobs.a.com', verified: true } },
      'GET /v9/projects/prj_1/domains/jobs.a.com': { status: 200, body: { name: 'jobs.a.com', verified: true } },
      'GET /v6/domains/jobs.a.com/config': { status: 200, body: { misconfigured: true, recommendedCNAME: [{ rank: 2, value: 'b.vercel-dns.com.' }, { rank: 1, value: 'a.vercel-dns-017.com.' }] } },
    })
    const r = await addBoardDomain('jobs.a.com', f, ENV)
    expect(r).toMatchObject({ status: 'pending_dns', verified: false, cnameTarget: 'a.vercel-dns-017.com' })
    expect(calls[0]).toMatchObject({ method: 'POST', auth: 'Bearer test-token' })
    expect(calls.every((c) => c.url.includes('teamId=team_1'))).toBe(true)
  })
  it('is verified once the project has it and DNS points at us', async () => {
    const { f } = mockFetch({
      'GET /v9/projects/prj_1/domains/jobs.a.com': { status: 200, body: { verified: true } },
      'GET /v6/domains/jobs.a.com/config': { status: 200, body: { misconfigured: false } },
    })
    expect(await checkBoardDomain('jobs.a.com', f, ENV)).toMatchObject({ status: 'verified', verified: true })
  })
  it('passes on the TXT record when Vercel asks for ownership proof', async () => {
    const { f } = mockFetch({
      'GET /v9/projects/prj_1/domains/jobs.a.com': { status: 200, body: { verified: false, verification: [{ type: 'TXT', domain: '_vercel.a.com', value: 'vc-domain-verify=jobs.a.com,abc' }] } },
      'POST /verify': { status: 400, body: { error: { code: 'missing_txt_record' } } },
      'GET /v6/domains/jobs.a.com/config': { status: 200, body: { misconfigured: true } },
    })
    expect(await checkBoardDomain('jobs.a.com', f, ENV)).toMatchObject({ status: 'pending_dns', txt: { name: '_vercel.a.com', value: 'vc-domain-verify=jobs.a.com,abc' } })
  })
  it('fails soft: a refusal, no answer, or missing variables come back as a status, never a throw', async () => {
    const refused = mockFetch({ 'POST /v10/projects/prj_1/domains': { status: 403, body: { error: { code: 'forbidden', message: 'Not authorized' } } } })
    expect(await addBoardDomain('jobs.a.com', refused.f, ENV)).toEqual({ status: 'error', verified: false, error: 'Not authorized' })
    const down = vi.fn(async () => { throw new Error('ECONNRESET') }) as unknown as typeof fetch
    expect((await addBoardDomain('jobs.a.com', down, ENV)).status).toBe('error')
    const none = mockFetch({})
    expect((await addBoardDomain('jobs.a.com', none.f, {})).error).toMatch(/not set/)
    expect(none.calls).toHaveLength(0)
  })
  it('treats a host already on the project as added', async () => {
    const { f } = mockFetch({
      'POST /v10/projects/prj_1/domains': { status: 409, body: { error: { code: 'domain_already_exists' } } },
      'GET /v9/projects/prj_1/domains/jobs.a.com': { status: 200, body: { verified: true } },
      'GET /v6/domains/jobs.a.com/config': { status: 200, body: { misconfigured: false } },
    })
    expect((await addBoardDomain('jobs.a.com', f, ENV)).status).toBe('verified')
  })
})
