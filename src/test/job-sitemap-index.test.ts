import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { PUBLIC_JOB_SEARCH_SQL, PUBLIC_JOB_SITEMAP_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

describe('the job sitemap index', () => {
  it('holds exactly the jobs the sitemap asks for (or Postgres cannot use it: rebuild it, see the SQL file)', () => {
    const file = flat(readFileSync('prisma/manual/2026-12-28-job-sitemap-shard-idx.sql', 'utf8').replace(/^--.*$/gm, ''))
    expect(PUBLIC_JOB_SITEMAP_SQL.values).toEqual([]) // a passed value never matches an index's WHERE
    expect(file.slice(file.indexOf(' WHERE ') + 7).replace(/;$/, '')).toBe(flat(PUBLIC_JOB_SITEMAP_SQL.sql))
  })

  it('asks for the public rules, with only the short-description test replaced by the longer one', () => {
    const publicRules = flat(PUBLIC_JOB_STATIC_SQL.sql)
    expect(publicRules).toContain(' AND length(description) >= 200')
    expect(flat(PUBLIC_JOB_SITEMAP_SQL.sql)).toBe(`${publicRules.replace(' AND length(description) >= 200', '')} AND ${flat(PUBLIC_JOB_SEARCH_SQL.sql)} AND octet_length(description) >= 1500`)
  })
})
