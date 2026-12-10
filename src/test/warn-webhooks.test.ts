import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { MAX_ATTEMPTS, displayUrl, isPrivateAddress, newWebhookSecret, nextAttemptAfter, signWebhook, validateWebhookUrl, verifyWebhookSignature } from '@/lib/warn/webhook-rules'

describe('signing', () => {
  it('is sha256= and the hex HMAC of "<timestamp>.<body>"', () => {
    const body = '{"event":"warn.test"}'
    const want = createHmac('sha256', 'whsec_abc').update(`1700000000.${body}`).digest('hex')
    expect(signWebhook('whsec_abc', 1700000000, body)).toBe(`sha256=${want}`)
  })
  it('verifies its own signature and refuses a changed body, timestamp or secret', () => {
    const sig = signWebhook('s1', 1, 'body')
    expect(verifyWebhookSignature('s1', 1, 'body', sig)).toBe(true)
    expect(verifyWebhookSignature('s1', 1, 'body!', sig)).toBe(false)
    expect(verifyWebhookSignature('s1', 2, 'body', sig)).toBe(false)
    expect(verifyWebhookSignature('s2', 1, 'body', sig)).toBe(false)
    expect(verifyWebhookSignature('s1', 1, 'body', 'short')).toBe(false)
  })
  it('makes a fresh secret each time', () => {
    const a = newWebhookSecret()
    expect(a).toMatch(/^whsec_[A-Za-z0-9_-]{32}$/)
    expect(newWebhookSecret()).not.toBe(a)
  })
})

describe('validateWebhookUrl', () => {
  const ok = (u: string) => validateWebhookUrl(u).ok
  it('takes a public https address', () => {
    expect(ok('https://hooks.zapier.com/hooks/catch/123/abc')).toBe(true)
    expect(ok('https://example.org:443/x')).toBe(true)
    expect(ok('https://8.8.8.8/x')).toBe(true)
  })
  it('refuses http, other schemes, credentials and odd ports', () => {
    expect(ok('http://example.org/x')).toBe(false)
    expect(ok('ftp://example.org/x')).toBe(false)
    expect(ok('https://user:pass@example.org/x')).toBe(false)
    expect(ok('https://example.org:8080/x')).toBe(false)
    expect(ok('not a url')).toBe(false)
    expect(ok('')).toBe(false)
  })
  it('refuses localhost, internal names and private addresses, however written', () => {
    for (const u of [
      'https://localhost/x', 'https://LOCALHOST./x', 'https://api.localhost/x', 'https://intranet/x', 'https://db.internal/x', 'https://printer.local/x',
      'https://127.0.0.1/x', 'https://10.1.2.3/x', 'https://172.16.0.1/x', 'https://192.168.1.1/x', 'https://169.254.169.254/latest/meta-data',
      'https://100.64.0.1/x', 'https://0.0.0.0/x', 'https://2130706433/x', 'https://0x7f.1/x',
      'https://[::1]/x', 'https://[fd00::1]/x', 'https://[fe80::1]/x', 'https://[::ffff:127.0.0.1]/x', 'https://[::ffff:a00:1]/x',
    ]) expect(ok(u), u).toBe(false)
  })
})

describe('isPrivateAddress', () => {
  it('knows the private, local and reserved ranges', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '172.31.255.255', '192.168.0.1', '169.254.1.1', '100.127.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1', '::1', '::', 'fc00::1', 'fe80::1', 'ff02::1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2001:db8::1', 'nonsense'])
      expect(isPrivateAddress(ip), ip).toBe(true)
  })
  it('passes public addresses', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])
      expect(isPrivateAddress(ip), ip).toBe(false)
  })
})

describe('retries', () => {
  const now = new Date('2026-12-10T00:00:00Z')
  it('backs off 1h, 2h, 4h, 8h (a few minutes early for the hourly run), then stops', () => {
    const hours = [1, 2, 3, 4].map((a) => (nextAttemptAfter(a, now)!.getTime() - now.getTime() + 5 * 60_000) / 3_600_000)
    expect(hours).toEqual([1, 2, 4, 8])
    expect(nextAttemptAfter(MAX_ATTEMPTS, now)).toBeNull()
  })
})

describe('displayUrl', () => {
  it('hides the query string, which can carry a token', () => {
    expect(displayUrl('https://hooks.example.org/in?token=secret')).toBe('hooks.example.org/in?…')
    expect(displayUrl('https://hooks.example.org/')).toBe('hooks.example.org')
  })
})
