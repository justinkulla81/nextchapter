import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
const { storedIfFresh, shardSql, STORED_MAX_AGE_MS, SHARDS } = await import('@/lib/seo/employer-live-figures')
const { LIVE_PUBLIC_SQL } = await import('@/lib/seo/employer-rankings')

// Employer pages read the nightly row (src/lib/seo/employer-live-figures.ts) in place of counting the employer's jobs on every render.

const figures = {
  agg: { open: 40, entry: 5, no_exp: 1, training: 2, ai_skill: 3, clearance: 0, no_sponsorship: 1, remote: 10, hybrid: 5, onsite: 25, full_time: 38, contract: 1, part_time: 1, posted_pay: 20, new7d: 4, median_age: 12.5 },
  skills: [{ name: 'SQL', count: 9 }],
  tools: [],
  certs: [],
  no_exp_rows: [{ id: 'cj1', title: 'Analyst', phrase: 'no experience needed' }],
  train_rows: [],
}

describe('stored employer figures', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')

  it('uses a row from the last few days', () => {
    expect(storedIfFresh({ figures, computedAt: new Date(now - 3600_000) }, now)?.agg?.open).toBe(40)
  })

  it('counts live when the row is missing, stale or malformed', () => {
    expect(storedIfFresh(null, now)).toBeNull()
    expect(storedIfFresh({ figures, computedAt: new Date(now - STORED_MAX_AGE_MS - 1) }, now)).toBeNull()
    expect(storedIfFresh({ figures: { skills: [] }, computedAt: new Date(now) }, now)).toBeNull()
    expect(storedIfFresh({ figures: null, computedAt: new Date(now) }, now)).toBeNull()
  })

  it('fills missing lists with empty ones', () => {
    const row = storedIfFresh({ figures: { agg: figures.agg }, computedAt: new Date(now) }, now)
    expect(row).toMatchObject({ skills: [], tools: [], certs: [], no_exp_rows: [], train_rows: [] })
  })

  it('counts with the same rules and limits as the live query', () => {
    const sql = shardSql()
    expect(sql).toContain(LIVE_PUBLIC_SQL)
    expect(sql).toContain(`mod(abs(hashtext("companyId")), ${SHARDS}) = $1`)
    for (const [col, limit] of [['skills', 10], ['aiToolsNamed', 6], ['aiCertsNamed', 4]] as const) {
      expect(sql).toMatch(new RegExp(`unnest\\(j\\."${col}"\\)[\\s\\S]*?rk <= ${limit} GROUP BY cid`))
    }
    expect(sql).toMatch(/"noExperiencePhrase" AS phrase[\s\S]*?rk <= 3 GROUP BY cid/)
    expect(sql).toMatch(/"trainingPhrase" AS phrase[\s\S]*?rk <= 1 GROUP BY cid/)
    // Every figure the page reads is built.
    const live = readFileSync('src/lib/seo/employer-insights.ts', 'utf8')
    for (const key of Object.keys(figures.agg)) {
      expect(live, key).toContain(`AS ${key}`)
      expect(sql, key).toContain(`'${key}'`)
    }
  })

  it('builds each per-company part once and never joins them by nested loop', () => {
    // 2026-12-19: unmaterialized parts joined by nested loop recomputed per company and timed out every slice at 240 s.
    const sql = shardSql()
    for (const cte of ['j', 'agg', 'sk', 'tl', 'ce', 'ne', 'tr']) expect(sql, cte).toContain(`${cte} AS MATERIALIZED (`)
    const src = readFileSync('src/lib/seo/employer-live-figures.ts', 'utf8')
    expect(src).toContain('SET LOCAL enable_nestloop = off')
  })
})
