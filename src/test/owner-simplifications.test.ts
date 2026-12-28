import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { brokenLinkTodo, judgeLink, linkCheckLine, linkDue, readLinkChecks } from '@/lib/newcomers/link-check'
import { boardOfLink, boardsInPage, cleanJobSourceLink, employerLinkId } from '@/lib/employer/job-source-ask'
import { HELD_FEATURE_KEYS, heldFeatureOn, withHeldFeature } from '@/lib/workforce/held-features'
import { jobApprovalFrom, skipsOrgReview } from '@/lib/workforce/job-approval'

// The owner's simplifications of 2026-12-21: newcomer link checks, the "Where do you post jobs?" ask, held features and the
// member-company job approval setting.

describe('newcomer link check', () => {
  it('flags 404, 410 and a missing host; never a block', () => {
    expect(judgeLink({ kind: 'status', status: 404 }, undefined).v).toBe('broken')
    expect(judgeLink({ kind: 'status', status: 410 }, undefined).v).toBe('broken')
    expect(judgeLink({ kind: 'dns' }, undefined).v).toBe('broken')
    expect(judgeLink({ kind: 'robots' }, undefined).v).toBe('check_by_hand')
    expect(judgeLink({ kind: 'status', status: 403 }, undefined).v).toBe('check_by_hand')
    expect(judgeLink({ kind: 'status', status: 429 }, undefined).v).toBe('check_by_hand')
    expect(judgeLink({ kind: 'status', status: 503, botCheck: true }, undefined).v).toBe('check_by_hand')
    expect(judgeLink({ kind: 'network' }, undefined).v).toBe('check_by_hand')
    expect(judgeLink({ kind: 'status', status: 200 }, undefined).v).toBe('ok')
    expect(judgeLink({ kind: 'status', status: 301 }, undefined).v).toBe('ok')
  })
  it('calls a 5xx broken only the second month running', () => {
    const first = judgeLink({ kind: 'status', status: 500 }, undefined)
    expect(first).toEqual({ v: 'server_error', n: 1 })
    expect(judgeLink({ kind: 'status', status: 502 }, { on: '2026-11-21', ...first })).toEqual({ v: 'broken', n: 2 })
    expect(judgeLink({ kind: 'status', status: 500 }, { on: '2026-11-21', v: 'ok' }).v).toBe('server_error')
  })
  it('asks each link monthly and shows the last check', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(linkDue(undefined, now)).toBe(true)
    expect(linkDue({ on: '2026-12-14', v: 'ok' }, now)).toBe(false)
    expect(linkDue({ on: '2026-11-20', v: 'ok' }, now)).toBe(true)
    expect(linkCheckLine({ on: '2026-12-06', v: 'ok' })).toBe('Last checked Dec 6, 2026')
    expect(linkCheckLine({ on: '2026-12-06', v: 'broken' })).toMatch(/^Link may be broken/)
    expect(linkCheckLine({ on: '2026-12-06', v: 'check_by_hand' })).toMatch(/check it by hand/)
    expect(brokenLinkTodo({ id: 'r1', title: 'Teach Kentucky' }, { on: '2026-12-06', v: 'broken' }, 'https://x.example.com').title).toBe('Link may be broken: Teach Kentucky')
  })
  it('reads only well-formed stored checks', () => {
    expect(readLinkChecks({ newcomerLinkChecks: { a: { on: '2026-12-06', v: 'ok' }, b: { on: 'x', v: 'ok' }, c: { on: '2026-12-06', v: 'gone' } } })).toEqual({ a: { on: '2026-12-06', v: 'ok' } })
    expect(readLinkChecks(null)).toEqual({})
  })
})

describe('"Where do you post jobs?"', () => {
  it('reads a board link on a system we read into its DiscoveredBoard id', () => {
    expect(boardOfLink('https://job-boards.greenhouse.io/acme/jobs/123')).toMatchObject({ id: 'greenhouse:acme' })
    expect(boardOfLink('https://jobs.lever.co/acme')).toMatchObject({ id: 'lever:acme' })
    expect(boardOfLink('https://acme.wd5.myworkdayjobs.com/en-US/Careers')).toMatchObject({ id: 'workday:acme|wd5|Careers' })
    expect(boardOfLink('https://careers.acme.com/jobs')).toBeNull()
  })
  it('finds job-system links on a careers page', () => {
    const html = '<a href="https://jobs.ashbyhq.com/acme">Openings</a><a href="/about">About</a><a href="https://jobs.ashbyhq.com/acme/123">Apply</a>'
    expect(boardsInPage(html).map((b) => b.id)).toEqual(['ashby:acme'])
  })
  it('accepts a public address only', () => {
    expect(cleanJobSourceLink('careers.example.com')).toEqual({ ok: true, url: 'https://careers.example.com/' })
    expect(cleanJobSourceLink('').ok).toBe(false)
    expect(cleanJobSourceLink('http://10.0.0.1/jobs').ok).toBe(false)
    expect(cleanJobSourceLink('http://intranet.local/jobs').ok).toBe(false)
    expect(employerLinkId('acme')).toBe('employer_link:acme')
  })
})

describe('held features', () => {
  it('are off unless turned on, one by one', () => {
    for (const k of HELD_FEATURE_KEYS) expect(heldFeatureOn({}, k)).toBe(false)
    const on = withHeldFeature({ moveVerification: { on: true } }, 'newcomerApplyThrough', true)
    expect(heldFeatureOn(on, 'newcomerApplyThrough')).toBe(true)
    expect(heldFeatureOn(on, 'proCareersPage')).toBe(false)
    expect(on.moveVerification).toEqual({ on: true })
    expect(heldFeatureOn(withHeldFeature(on, 'newcomerApplyThrough', false), 'newcomerApplyThrough')).toBe(false)
    expect(heldFeatureOn({ heldFeatures: { proCareersPage: 'yes' } }, 'proCareersPage')).toBe(false)
  })
  it('nothing outside the dev preview links to the held internship previews', () => {
    const hits: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) {
          if (!p.includes(join('app', 'dev-preview'))) walk(p)
        } else if (/\.(tsx?|mdx?)$/.test(f) && /dev-preview\/(intern-cohort|internship-journey)/.test(readFileSync(p, 'utf8'))) hits.push(p)
      }
    }
    walk(join(process.cwd(), 'src'))
    expect(hits.filter((h) => !h.endsWith('owner-simplifications.test.ts'))).toEqual([])
  })
})

describe('member companies’ jobs skip the review when the organization says so', () => {
  it('only when on, for a current member', () => {
    expect(jobApprovalFrom({}).autoApproveMembers).toBe(false)
    const on = jobApprovalFrom({ jobApproval: { autoApproveMembers: true } })
    expect(skipsOrgReview(on, { memberCompanyId: 'mc1', currentMember: true })).toBe(true)
    expect(skipsOrgReview(on, { memberCompanyId: 'mc1', currentMember: false })).toBe(false)
    expect(skipsOrgReview(on, { memberCompanyId: null, currentMember: true })).toBe(false)
    expect(skipsOrgReview({ autoApproveMembers: false }, { memberCompanyId: 'mc1', currentMember: true })).toBe(false)
  })
})
