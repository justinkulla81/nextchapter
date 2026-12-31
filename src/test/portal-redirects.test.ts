import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match'

// Redirects in next.config.ts run before the proxy, on every host. One written for a main-site address must not catch a portal's own
// page: /hiring/signup on employer. went to the job board, and /signup on recruiter. and coach. to the job seeker's sign-up (2026-12-30).
type Rule = { source: string; has?: { type: string; value?: string }[]; missing?: { type: string; value?: string }[]; destination: string }
let rules: Rule[]
let hosts: typeof import('@/lib/portal-hosts')

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_PORTAL_SUBDOMAINS', 'recruiter,coach,employer,candidate')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://launchyournextchapter.com')
  vi.resetModules()
  hosts = await import('@/lib/portal-hosts')
  const config = (await import('../../next.config')).default
  rules = ((await config.redirects?.()) ?? []) as Rule[]
})

const onHost = (m: { type: string; value?: string }, host: string) => m.type === 'host' && new RegExp(`^${m.value}$`).test(host)
const skips = (r: Rule, host: string) => (r.missing ?? []).some((m) => onHost(m, host)) || (r.has ?? []).some((m) => m.type === 'host' && !onHost(m, host))
const caughtBy = (host: string, path: string) =>
  rules.find((r) => !skips(r, host) && getPathMatch(r.source, { removeUnnamedParams: true, strict: true })(path))

/** Every page address under an app folder, with a made-up value for each [param]. */
function pages(dir: string, at: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isFile()) return /^(page|route)\.tsx?$/.test(e.name) ? [at] : []
    const seg = /^\(.*\)$/.test(e.name) ? '' : `/${e.name.replace(/^\[.*\]$/, 'abc123')}`
    return pages(join(dir, e.name), `${at}${seg}`)
  })
}

describe('main-site redirects leave the portals alone', () => {
  it('no page of the recruiter, coach or employer portal is redirected', () => {
    const caught: string[] = []
    for (const folder of ['recruiters', 'support/coach', 'talent', 'employer']) {
      for (const path of pages(join('src/app', folder), `/${folder}`)) {
        const h = hosts.hostForAppPath(path)
        if (!h) continue
        const pub = hosts.publicPathFor(h, path)
        const hit = pub === '/' ? undefined : caughtBy(`${h}.launchyournextchapter.com`, pub)
        if (hit) caught.push(`${h}: ${pub} -> ${hit.destination}`)
      }
    }
    expect(caught).toEqual([])
  })
  it('the college and workforce log-ins are their own', () => {
    for (const k of ['workforce', 'highered']) expect(caughtBy(`${k}.launchyournextchapter.com`, '/login')).toBeUndefined()
  })
  it('the main site keeps them', () => {
    for (const [from, to] of [['/login', '/auth/login'], ['/signup', '/auth/signup'], ['/hiring', '/jobs'], ['/hiring/acme', '/jobs']]) {
      expect(caughtBy('launchyournextchapter.com', from)?.destination).toBe(to)
    }
  })
})

describe('the confirmation email link', () => {
  const at = (q: string) => hosts.confirmsOnCandidateHost('/auth/callback', new URLSearchParams(q))
  it('moves to the candidate host before the token is used', () => {
    expect(at('token_hash=abc&type=email_change&next=secure-account')).toBe(true)
  })
  it('leaves every other callback where it is', () => {
    expect(at('code=abc&next=recruiter')).toBe(false)
    expect(at('code=abc')).toBe(false)
  })
})

describe('noexperienceneeded.ai', () => {
  it('opens the challenge, and keeps any other address', () => {
    for (const host of ['noexperienceneeded.ai', 'www.noexperienceneeded.ai']) {
      expect(caughtBy(host, '/')?.destination).toBe('https://launchyournextchapter.com/noexperience')
      expect(caughtBy(host, '/noexperience/weekly')?.destination).toBe('https://launchyournextchapter.com/:path+')
    }
    expect(caughtBy('launchyournextchapter.com', '/')).toBeUndefined()
  })
})
