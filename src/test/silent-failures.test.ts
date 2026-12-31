import { describe, expect, it } from 'vitest'
import { watchedSchedules, jobNameFromPath } from '@/lib/cron/schedule'
import { undeliveredOwnAddresses } from '@/lib/email/own-address-rules'
import { brokenStates } from '@/lib/warn/reader-health-rules'
import { resolveOhioFile, resolveSouthCarolinaPdfs } from '@/lib/warn/states'

const now = new Date('2026-12-31T12:00:00Z')
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000)

describe('job names', () => {
  it('drops the query, as runs are recorded, and watches each job once', () => {
    expect(jobNameFromPath('/api/cron/competitor-watch?job=refresh')).toBe('competitor-watch')
    const jobs = watchedSchedules().map((s) => s.job)
    expect(new Set(jobs).size).toBe(jobs.length)
    expect(jobs.some((j) => j.includes('?'))).toBe(false)
  })
})

describe('mail to our own addresses', () => {
  const ev = (type: string, to: string[]) => ({ type, data: { email_id: 'e', to } })
  it('names our undelivered addresses only', () => {
    expect(undeliveredOwnAddresses(ev('email.bounced', ['NextChapter <Careers@launchyournextchapter.com>', 'a@b.com']))).toEqual(['careers@launchyournextchapter.com'])
    expect(undeliveredOwnAddresses(ev('email.suppressed', ['careers@launchyournextchapter.com']))).toHaveLength(1)
    expect(undeliveredOwnAddresses(ev('email.delivered', ['careers@launchyournextchapter.com']))).toEqual([])
    expect(undeliveredOwnAddresses(ev('email.bounced', ['a@b.com']))).toEqual([])
  })
})

describe('state layoff readers', () => {
  const base = { lastError: null, lastNewAt: ago(3), filedInYear: 80, lastOkAt: ago(1) }
  it('flags a state that stopped being read, or reads but went quiet for far longer than usual', () => {
    const out = brokenStates([
      { ...base, state: 'TX' },
      { ...base, state: 'OH', lastOkAt: ago(57), lastError: 'OH WARN returned 404' },
      { ...base, state: 'SC', lastNewAt: ago(58), filedInYear: 45 },
      { ...base, state: 'SD', lastNewAt: ago(107), filedInYear: 4 },
      { ...base, state: 'NV', lastOkAt: ago(65) },
    ], now)
    expect(out.map((b) => b.state)).toEqual(['OH', 'SC'])
    expect(out[0].why).toContain('404')
  })
  it('reads the current file off the Ohio page', () => {
    const f = 'https://dam.assets.ohio.gov/raw/upload/f_auto/q_auto/v1793811553/jfs.ohio.gov/warn/WARN%202026/2026-warn-notice.csv'
    expect(resolveOhioFile(`{\\"url\\":\\"${f.replace(/2026/g, '2025')}\\"},{\\"url\\":\\"${f}\\"}`)).toBe(f)
    expect(resolveOhioFile('<p>none</p>')).toBeNull()
  })
  it('accepts the suffix South Carolina adds to a re-uploaded file', () => {
    const html = '<a href="/sites/scworks/files/2026%20South%20Carolina%20WARN_Report%2012112026_0.pdf">x</a><a href="/sites/scworks/files/2025%20South%20Carolina%20WARN_Report%2001162026.pdf">x</a>'
    expect(resolveSouthCarolinaPdfs(html)[0]).toContain('12112026_0.pdf')
  })
})
