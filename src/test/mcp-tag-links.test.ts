import { describe, expect, it } from 'vitest'
import { tagSiteLinks } from '@/lib/mcp/tracking'

describe('tagSiteLinks', () => {
  it('tags our links anywhere in the answer, and only ours', () => {
    const out = tagSiteLinks({ jobs: [{ url: 'https://launchyournextchapter.com/jobs/abc', apply: 'https://boards.greenhouse.io/x' }], browse_more: 'https://launchyournextchapter.com/jobs?q=nurse#top', n: 3 }, 'search_jobs')
    expect(out.jobs[0].url).toBe('https://launchyournextchapter.com/jobs/abc?utm_source=nextchapter_mcp&utm_medium=assistant&utm_campaign=search_jobs')
    expect(out.jobs[0].apply).toBe('https://boards.greenhouse.io/x')
    expect(out.browse_more).toBe('https://launchyournextchapter.com/jobs?q=nurse&utm_source=nextchapter_mcp&utm_medium=assistant&utm_campaign=search_jobs#top')
    expect(out.n).toBe(3)
  })
  it('leaves a link that already has a source', () => {
    expect(tagSiteLinks('https://launchyournextchapter.com/x?utm_source=a', 't')).toBe('https://launchyournextchapter.com/x?utm_source=a')
  })
})
