import { describe, it, expect } from 'vitest'
import { careerSiteJobUrls, icimsPageCount, icimsPlace, parseIcimsList, parseRobots, robotsAllows, sitemapChildren } from '@/lib/jobs/employer-site-core'

const host = 'careers-acme.icims.com'
const card = (id: string, title: string, loc: string, extra = '') => `<li class="iCIMS_JobCardItem"><div class="row">
<div class="col-xs-12 title"><a href="https://${host}/jobs/${id}/some-title/job?in_iframe=1" class="iCIMS_Anchor" title="${id} - ${title}">
<span class="sr-only field-label">Title</span><h3 >${title}</h3></a></div>
<dl><div class="iCIMS_JobHeaderTag"><dt class="iCIMS_JobHeaderField"><span class="glyphicons"></span>
<span class="sr-only field-label">Location : Location</span>
</dt>
<dd class="iCIMS_JobHeaderData"><span >${loc}</span>
</dd></div>${extra}</dl></div></li>`

describe('iCIMS list pages', () => {
  it('reads each job with its title and every location', () => {
    const extra = `<div class="iCIMS_JobHeaderTag"><dt class="iCIMS_JobHeaderField"><span class="glyphicons"></span>
<span class="sr-only field-label">Additional Locations</span>
</dt>
<dd class="iCIMS_JobHeaderData"><span >US-UT-Taylorsville | US-CO-Golden</span>
</dd></div>`
    const html = `<div>Page 1 of 5</div><ul>${card('12314', 'Senior Biologist', 'US-CO-Denver', extra)}${card('12249', 'Engineer &amp; Planner', 'US-MA-Boston')}</ul>`
    expect(parseIcimsList(html, host)).toEqual([
      { id: '12314', title: 'Senior Biologist', url: `https://${host}/jobs/12314/job`, locations: ['US-CO-Denver', 'US-UT-Taylorsville', 'US-CO-Golden'] },
      { id: '12249', title: 'Engineer & Planner', url: `https://${host}/jobs/12249/job`, locations: ['US-MA-Boston'] },
    ])
    expect(icimsPageCount(html)).toBe(5)
    expect(icimsPageCount('<div></div>')).toBe(1)
  })
  it('turns an iCIMS location into a place', () => {
    expect(icimsPlace('US-CO-Denver')).toBe('Denver, CO')
    expect(icimsPlace('Remote')).toBe('Remote')
  })
})

describe('career sites', () => {
  it('reads robots rules for every agent', () => {
    const r = parseRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 5\nDisallow: /jobs/*login\nSitemap: https://x.org/sitemap.xml')
    expect(r).toEqual({ disallowAll: false, crawlDelaySec: 5, sitemaps: ['https://x.org/sitemap.xml'], disallow: ['/jobs/*login'] })
    expect(robotsAllows(r, '/jobs/123')).toBe(true)
    expect(robotsAllows(r, '/jobs/123/login')).toBe(false)
    expect(parseRobots('User-agent: *\nDisallow: /').disallowAll).toBe(true)
  })
  it('lists job pages from a sitemap and its index', () => {
    const idx = '<sitemapindex><sitemap><loc>https://careers.x.org/us/en/sitemap1.xml</loc></sitemap></sitemapindex>'
    expect(sitemapChildren(idx)).toEqual(['https://careers.x.org/us/en/sitemap1.xml'])
    expect(sitemapChildren('<urlset></urlset>')).toEqual([])
    const xml = `<urlset>
      <url><loc>https://careers.x.org/us/en/job/R-36671/Pediatric-Surgeon</loc></url>
      <url><loc>https://careers.x.org/jobs/99492?lang=en-us</loc></url>
      <url><loc>https://careers.x.org/us/en/c/nursing-jobs</loc></url>
      <url><loc>https://careers.x.org/us/en/blogarticle/hello</loc></url>
      <url><loc>https://other.org/jobs/1</loc></url>
    </urlset>`
    expect(careerSiteJobUrls(xml, 'careers.x.org')).toEqual(['https://careers.x.org/us/en/job/R-36671/Pediatric-Surgeon', 'https://careers.x.org/jobs/99492?lang=en-us'])
  })
})
