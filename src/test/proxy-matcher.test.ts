import { describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { AI_CRAWLERS } from '@/lib/http/ai-crawlers'
import { PAUSED_HEAVY_PREFIXES } from '@/lib/paused-pages'

vi.mock('@/lib/supabase/middleware', () => ({ updateSession: vi.fn() }))
const { config } = await import('@/proxy')

// The proxy's matcher leaves the big public page families out for a signed-out, non-AI visitor on the main site
// (src/proxy.ts). These checks keep that from dropping anyone who needs the proxy.

const MAIN = 'https://launchyournextchapter.com'
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

function runs(url: string, opts: { ua?: string; cookies?: Record<string, string>; host?: string } = {}) {
  const u = new URL(url)
  const headers: Record<string, string> = { 'user-agent': opts.ua ?? BROWSER, host: opts.host ?? u.host }
  return unstable_doesMiddlewareMatch({ config, url, headers, cookies: opts.cookies })
}

describe('proxy matcher', () => {
  it('skips a public record page for a signed-out visitor or search crawler on the main site', () => {
    for (const path of ['/jobs/cms50uhg500hxsc07zm7dcn85', '/employers/acme-corp', '/layoffs/california', '/jobs/title/data-analyst/seattle-wa', '/salaries/nurse', '/rankings/best-cities-for-ai-jobs']) {
      expect(runs(`${MAIN}${path}`), path).toBe(false)
      expect(runs(`${MAIN}${path}`, { ua: GOOGLEBOT }), path).toBe(false)
    }
  })

  it('runs for a member (session or marker cookie), so the portal redirect and session refresh still happen', () => {
    const job = `${MAIN}/jobs/cms50uhg500hxsc07zm7dcn85`
    expect(runs(job, { cookies: { nc_member: '1' } })).toBe(true)
    expect(runs(job, { cookies: { 'sb-uvoulytrsrxasqzutlmq-auth-token': 'x' } })).toBe(true)
    expect(runs(job, { cookies: { 'sb-uvoulytrsrxasqzutlmq-auth-token.0': 'x' } })).toBe(true)
    expect(runs(job, { cookies: { ph_phc_x_posthog: 'y' } })).toBe(false)
  })

  it('runs for every named AI crawler, so the crawler log keeps counting them', () => {
    for (const c of AI_CRAWLERS) {
      expect(runs(`${MAIN}/jobs/cms50uhg500hxsc07zm7dcn85`, { ua: `Mozilla/5.0 (compatible; ${c.bot}/1.0)` }), c.bot).toBe(true)
      expect(runs(`${MAIN}/employers/acme`, { ua: c.match }), c.bot).toBe(true)
    }
  })

  it('runs on every host but the main site', () => {
    expect(runs('https://candidate.launchyournextchapter.com/jobs/cms50uhg500hxsc07zm7dcn85')).toBe(true)
    expect(runs('https://highered.launchyournextchapter.com/employers/acme')).toBe(true)
    expect(runs('https://www.launchyournextchapter.com/employers/acme')).toBe(false)
  })

  it('runs for addresses the proxy fixes (capitals, trailing punctuation) and for every other page', () => {
    for (const path of ['/Jobs/cms50uhg500hxsc07zm7dcn85', '/employers/acme.', '/employers/acme)', '/', '/jobs', '/dashboard', '/onboarding/desire', '/places/wa', '/industries/tech', '/support/admin', '/auth/login']) {
      expect(runs(`${MAIN}${path}`), path).toBe(true)
    }
  })

  it('treats a trailing slash and a page-data (RSC) request the same way', () => {
    expect(runs(`${MAIN}/employers/acme/`)).toBe(false)
    expect(runs(`${MAIN}/employers/acme/`, { cookies: { nc_member: '1' } })).toBe(true)
    expect(runs(`${MAIN}/employers/acme?_rsc=abc`)).toBe(false)
    expect(runs(`${MAIN}/employers/acme?_rsc=abc`, { cookies: { nc_member: '1' } })).toBe(true)
  })

  it('still skips static files', () => {
    expect(runs(`${MAIN}/jobs/sitemap/0.xml`)).toBe(false)
    expect(runs(`${MAIN}/_next/static/chunks/a.js`)).toBe(false)
  })

  it('keeps the PAUSE_HEAVY_PAGES families on the proxy, and lists every crawler in the user-agent pattern', () => {
    const src = readFileSync('src/proxy.ts', 'utf8')
    const skip = /\(\?:((?:[a-z-]+\|)+[a-z-]+)\)\/\[a-z0-9\]/.exec(src)?.[1].split('|') ?? []
    expect(skip.length).toBeGreaterThan(5)
    for (const p of PAUSED_HEAVY_PREFIXES) expect(skip).not.toContain(p.slice(1))
    const ci = (s: string) => s.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`)
    for (const c of AI_CRAWLERS) expect(src, c.bot).toContain(ci(c.match))
  })

  it('runs for any /demo/<name> on the main site, so a typed guess is sent to the demo page instead of a 404', () => {
    for (const path of ['/demo', '/demo/workforce', '/demo/louisville-talent']) expect(runs(`${MAIN}${path}`), path).toBe(true)
  })

  it('serves every main-site demo page (src/app/demo/<name>, other than workforce) instead of redirecting it to the demo picker', () => {
    const src = readFileSync('src/proxy.ts', 'utf8')
    const listed = src.match(/MAIN_SITE_DEMOS[^=]*= new Set\(\[([^\]]*)\]/)?.[1] ?? ''
    const pages = readdirSync('src/app/demo', { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'workforce').map((d) => d.name)
    for (const name of pages) expect(listed, name).toContain(`'/demo/${name}'`)
  })
})
