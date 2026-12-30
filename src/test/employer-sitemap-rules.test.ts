import { describe, expect, it } from 'vitest'
import { boardsForSitemapRun, heldJobs, isSitemapIndex, jobIdOf, jobLinks, locsOf, robotsSitemaps, SITEMAP_GROUPS } from '@/lib/jobs/employer-sitemap-rules'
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

describe('heldJobs: a second copy is the same title at the same place (2026-12-30 check)', () => {
  const held = heldJobs([
    { title: 'Chief Anesthesiologist', location: 'Brockton, MA, United States' },
    { title: 'Medical Assistant', location: 'Anaheim, CA, US' },
    { title: 'Staff Nurse', location: null },
  ])
  it('skips the same job under another link, whatever the place format', () => {
    expect(held.has('Chief Anesthesiologist', 'Brockton, MA')).toBe(true)
    expect(held.has('chief anesthesiologist', 'brockton, ma, US')).toBe(true)
  })
  it('keeps the same title in another town', () => {
    expect(held.has('Chief Anesthesiologist', 'Laredo, TX')).toBe(false)
    expect(held.has('Medical Assistant', 'Oakland, CA')).toBe(false)
  })
  it('lets the title decide when a side has no town', () => {
    expect(held.has('Staff Nurse', 'San Antonio, TX')).toBe(true)
    expect(held.has('Medical Assistant', 'CA')).toBe(true)
    expect(held.has('Medical Assistant', null)).toBe(true)
  })
  it('counts jobs it adds during a run', () => {
    const h = heldJobs([])
    h.add('Anesthesiologist', 'Bradenton, FL')
    expect(h.has('Anesthesiologist', 'Bradenton, FL')).toBe(true)
    expect(h.has('Anesthesiologist', 'Sarasota, FL')).toBe(false)
  })
})
