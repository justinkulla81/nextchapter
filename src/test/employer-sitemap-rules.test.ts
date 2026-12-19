import { describe, expect, it } from 'vitest'
import { boardsForSitemapRun, isSitemapIndex, jobIdOf, jobLinks, locsOf, robotsSitemaps, SITEMAP_GROUPS } from '@/lib/jobs/employer-sitemap-rules'
import { EMPLOYER_SITEMAP_BOARDS } from '@/lib/jobs/employer-sitemap-boards'

describe('employer sitemap rules', () => {
  it('reads sitemap files and robots.txt', () => {
    expect(locsOf('<urlset><url><loc>https://a.com/job/1?x=1&amp;y=2</loc></url><url><loc><![CDATA[https://a.com/job/2]]></loc></url></urlset>')).toEqual(['https://a.com/job/1?x=1&y=2', 'https://a.com/job/2'])
    expect(isSitemapIndex('<?xml version="1.0"?><sitemapindex xmlns="x">')).toBe(true)
    expect(robotsSitemaps('User-agent: *\nSitemap: https://a.com/s.xml\nsitemap:https://a.com/t.xml')).toEqual(['https://a.com/s.xml', 'https://a.com/t.xml'])
  })
  it('keeps one link per job, the English copy, and drops search pages', () => {
    const links = jobLinks([
      'https://jobs.x.com/en/job/houston/engineer/185/104805875056',
      'https://jobs.x.com/fr/job/houston/ingenieur/185/104805875056',
      'https://jobs.x.com/en/job/',
      'https://jobs.x.com/about',
      'https://other.com/en/job/a/b/1/2',
    ], 'jobs.x.com', '/en/job/')
    expect(links).toEqual(['https://jobs.x.com/en/job/houston/engineer/185/104805875056'])
    expect(jobIdOf('https://careers.nike.com/de/x/job/R-97901')).toBe('r-97901')
  })
  it('reads every board once in SITEMAP_GROUPS runs', () => {
    const seen = new Set<string>()
    for (let i = 0; i < SITEMAP_GROUPS; i++) boardsForSitemapRun(EMPLOYER_SITEMAP_BOARDS, new Date(i * 7_200_000)).forEach((b) => seen.add(b.host))
    expect(seen.size).toBe(EMPLOYER_SITEMAP_BOARDS.length)
  })
})
