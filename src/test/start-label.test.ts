import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { START_LABEL } from '@/lib/onboarding/start-label'

// The free first step has one name in public copy (owner, 2026-12-30): "hireability score". "Market Reality Assessment" is only for
// pages inside the account, staff pages, legal pages and code comments.
const PUBLIC = ['src/components/home', 'src/components/marketing', 'src/components/capture', 'src/components/seo', 'src/components/start', 'src/components/faq-data.ts', 'src/lib/capture', 'src/lib/seo', 'src/lib/journeys', 'src/lib/org-claims', 'src/lib/constants/personas.ts', 'src/lib/constants/persona-faq.ts', 'src/lib/leads/first-week-plans.ts', 'src/app/about', 'src/app/how-it-works', 'src/app/funding', 'src/app/after-a-layoff', 'src/app/llms.txt', 'src/app/opengraph-image.tsx']
// A sample of the report inside the account, which keeps its own name.
const REVIEWED = ['src/components/marketing/SampleMarketRealityReport.tsx']

describe('the free first step has one name', () => {
  it('is the hireability score', () => {
    expect(START_LABEL).toBe('Get your hireability score')
  })

  it('public copy never calls it an assessment', () => {
    const files = execFileSync('git', ['ls-files', ...PUBLIC], { encoding: 'utf8' }).trim().split('\n').filter((f) => /\.tsx?$/.test(f) && !REVIEWED.includes(f))
    expect(files.length).toBeGreaterThan(50)
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${f}:${i + 1}` }))
        .filter(({ line }) => /Market Reality Assessment|free assessment|hireability assessment/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line))
        .map(({ at }) => at),
    )
    expect(hits).toEqual([])
  })
})
