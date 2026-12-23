import { describe, expect, it } from 'vitest'
import { failureKind, flagFor, isBlocked, lastFailureFor, noteAnswer, READER_KEY_SQL, readerKey } from '@/lib/jobs/reader-health-rules'

describe('readerKey', () => {
  it('keys a single-employer host by its host', () => {
    expect(readerKey('https://UofLHealth.wd1.myworkdayjobs.com/en-US/UofLHealth/job/Louisville/RN_R123')).toBe('uoflhealth.wd1.myworkdayjobs.com')
    expect(readerKey('https://uoflhealth.wd1.myworkdayjobs.com/UofLHealth/')).toBe('uoflhealth.wd1.myworkdayjobs.com')
  })
  it('keys a shared board host by host and board slug', () => {
    expect(readerKey('https://boards.greenhouse.io/SpaceX/jobs/123')).toBe('boards.greenhouse.io/spacex')
    expect(readerKey('https://jobs.lever.co/acme/abc')).toBe('jobs.lever.co/acme')
  })
  it('is mirrored by the SQL expression', () => {
    expect(READER_KEY_SQL).toContain("'boards.greenhouse.io'")
    expect(READER_KEY_SQL).toContain("split_part(url, '/', 4)")
  })
})

describe('failureKind', () => {
  it('names a Cloudflare challenge before its status', () => {
    expect(failureKind(429, 'challenge')).toBe('challenge')
    expect(failureKind(403, null)).toBe('http-403')
    expect(failureKind(0, null)).toBe('error')
    expect(failureKind(200, null)).toBeNull()
    expect(isBlocked('challenge')).toBe(true)
    expect(isBlocked('http-500')).toBe(false)
  })
  it('remembers the latest answer per host', () => {
    noteAnswer('https://x.wd5.myworkdayjobs.com/wday/cxs/x/site/jobs', 403, 'challenge')
    expect(lastFailureFor('https://x.wd5.myworkdayjobs.com/site/')).toBe('challenge')
    noteAnswer('https://x.wd5.myworkdayjobs.com/wday/cxs/x/site/jobs', 200)
    expect(lastFailureFor('https://x.wd5.myworkdayjobs.com/site/')).toBeNull()
  })
})

describe('flagFor', () => {
  it('flags a fall of more than half from 10 or more jobs', () => {
    expect(flagFor(120, 1, null)).toBe('drop')
    expect(flagFor(20, 10, null)).toBeNull()
    expect(flagFor(9, 0, null)).toBeNull()
    expect(flagFor(null, 0, null)).toBeNull()
  })
  const at = new Date('2026-12-23T12:00:00Z')
  const hoursAgo = (h: number) => new Date(at.getTime() - h * 3_600_000)
  it('flags a reader that worked and has stayed broken for a day', () => {
    expect(flagFor(50, 50, { failStreak: 2, lastFailure: 'http-500', lastFailedLast: true, lastOkAt: hoursAgo(30), at })).toBeNull()
    expect(flagFor(50, 50, { failStreak: 3, lastFailure: 'http-500', lastFailedLast: true, lastOkAt: hoursAgo(30), at })).toBe('failing')
    expect(flagFor(50, 50, { failStreak: 2, lastFailure: 'challenge', lastFailedLast: true, lastOkAt: hoursAgo(30), at })).toBe('blocked')
    // Worked a week ago by its count, with no good read recorded since.
    expect(flagFor(40, 0, { failStreak: 2, lastFailure: 'challenge', lastFailedLast: true, lastOkAt: null, at })).toBe('blocked')
  })
  it('does not flag a passing challenge', () => {
    expect(flagFor(50, 50, { failStreak: 1, lastFailure: 'challenge', lastFailedLast: true, lastOkAt: hoursAgo(30), at })).toBeNull()
    expect(flagFor(50, 50, { failStreak: 4, lastFailure: 'challenge', lastFailedLast: true, lastOkAt: hoursAgo(5), at })).toBeNull()
  })
  it('does not flag a reader that never worked', () => {
    expect(flagFor(null, 0, { failStreak: 9, lastFailure: 'challenge', lastFailedLast: true, lastOkAt: null, at })).toBeNull()
    expect(flagFor(0, 0, { failStreak: 9, lastFailure: 'http-500', lastFailedLast: true, lastOkAt: null, at })).toBeNull()
  })
})
