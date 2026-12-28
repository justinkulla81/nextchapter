import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { jazzPageDescription, jobviteMetaTowns, jobviteTotal, parseIsolvedSitemap, parseJazzList, parseJobviteList, workableLocations, workableUrl } from '@/lib/jobs/regional-ats-core'
import {
  REGION_TOWN_NAMES, regionPlace, REGIONAL_ISOLVED_BOARDS, REGIONAL_JAZZHR_BOARDS, REGIONAL_JOBVITE_BOARDS, REGIONAL_SMARTRECRUITERS_BOARDS,
  REGIONAL_WORKABLE_BOARDS, REGIONAL_WORKDAY_BOARDS,
} from '@/lib/jobs/regional-employer-boards'
import { summarizeRegionCoverage } from '@/lib/jobs/region-coverage'

describe('small-employer readers', () => {
  it('reads a JazzHR list page: id/title path, title and town', () => {
    const html = `<li class="list-group-item">
      <h3 class='list-group-item-heading'><a href="https://boyshaven.applytojob.com/apply/yssCPm6kFH/Case-Manager-Independent-Living-Program">
        Case Manager – Independent Living Program  </a></h3>
      <ul class='list-inline list-group-item-text'><li><i class='fa fa-map-marker'></i>Louisville, KY</li></ul></li>`
    expect(parseJazzList('boyshaven', html)).toEqual([
      { id: 'yssCPm6kFH', path: 'yssCPm6kFH/Case-Manager-Independent-Living-Program', title: 'Case Manager – Independent Living Program', location: 'Louisville, KY' },
    ])
  })

  // A JazzHR job page with no schema.org JobPosting (only an Organization block), as boyshaven.applytojob.com served it on 2026-12-28.
  it('reads a JazzHR job page that has no JobPosting data from its description block', () => {
    const page = `<script type="application/ld+json">{"@type": "Organization", "name": "Boys & Girls Haven"}</script>
      <div class="job-attributes-container"><div title="Location"><i class='fa fa-map-marker'></i>Louisville, KY</div>
      <div id='resumator-job-employment' title="Type">
                    <i class='fa fa-clock-o'></i>Contracted                </div></div>
      <div class='page-body job-details'><div class='container'><div class='row'>
      <div class='col col-xs-7 description' id="job-description">
        <p>Position Overview:<br>Haven Family Counseling is seeking contract therapists.</p><p>Licensure required.</p>
        <div class="resumator-mobile-apply-wrapper mobile"><a class="btn">Share</a></div>
      <div id="job-application-form-container" class='col col-xs-5 job-application-form'><form>Name</form></div>`
    const d = jazzPageDescription(page)
    expect(d.employment).toBe('Contracted')
    expect(d.html).toContain('Haven Family Counseling is seeking contract therapists.')
    expect(d.html).toContain('Licensure required.')
    expect(d.html).not.toContain('Share')
    expect(d.html).not.toContain('<form>')
    expect(jazzPageDescription('<html><body>No description here</body></html>')).toEqual({ html: '', employment: null })
  })

  it('reads job ids from an isolved Hire sitemap in either form', () => {
    const xml = '<urlset><url><loc>https://www.applicantpro.com/openings/hchin/jobs/3652687</loc></url><url><loc>https://PRA.isolvedhire.com/jobs/1271257.html</loc></url></urlset>'
    expect(parseIsolvedSitemap(xml)).toEqual(['3652687', '1271257'])
  })

  it('reads a Jobvite list and the towns a job page names', () => {
    const html = `<td class="jv-job-list-name"><a href="//jobs.jobvite.com/samtec/job/oAepAfwx">Connector Product Design Engineer</a></td>
      <td class="jv-job-list-location"><div class="jv-meta"> 4 Locations </div></td></tr><tr>
      <td class="jv-job-list-name"><a href="//jobs.jobvite.com/samtec/job/oO53Afwg">Quality Manager TOLP</a></td>
      <td class="jv-job-list-location"> New Albany,
        Indiana </td>
      <div class="jv-pagination-text">1-2 of 2 </div>`
    expect(parseJobviteList('samtec', html)).toEqual([
      { id: 'oAepAfwx', title: 'Connector Product Design Engineer', location: '4 Locations' },
      { id: 'oO53Afwg', title: 'Quality Manager TOLP', location: 'New Albany, Indiana' },
    ])
    expect(jobviteTotal(html)).toBe(2)
    const page = `<p class="jv-job-detail-meta">Engineering<span class='jv-inline-separator'></span>
      New Albany,
      Indiana <span class="jv-inline-separator"></span> Columbia, South Carolina <span class="jv-inline-separator"></span> United States </p>`
    expect(jobviteMetaTowns(page)).toEqual(['New Albany, Indiana', 'Columbia, South Carolina'])
    expect(regionPlace('New Albany, Indiana')).toEqual({ city: 'New Albany', state: 'IN' })
  })

  it('reads a Workable job\'s towns and links it the way the widget does', () => {
    expect(workableLocations({ shortcode: 'A1', title: 'Civil Designer', city: 'Louisville', state: 'Kentucky', locations: [{ city: 'Jeffersonville', region: 'Indiana' }] }))
      .toEqual(['Louisville, Kentucky', 'Jeffersonville, Indiana'])
    expect(workableUrl({ slug: 'ohm-advisors', employer: 'OHM Advisors', place: 'Louisville, KY' }, 'A1')).toBe('https://apply.workable.com/ohm-advisors/j/A1/')
  })

  it('lists each new board once, with a place in the region', () => {
    const keys = [...REGIONAL_WORKABLE_BOARDS, ...REGIONAL_JAZZHR_BOARDS, ...REGIONAL_JOBVITE_BOARDS].map((b) => b.slug)
      .concat(REGIONAL_ISOLVED_BOARDS.map((b) => b.host), REGIONAL_SMARTRECRUITERS_BOARDS.map((b) => b.token))
    expect(new Set(keys).size).toBe(keys.length)
    for (const b of [...REGIONAL_WORKABLE_BOARDS, ...REGIONAL_JAZZHR_BOARDS, ...REGIONAL_JOBVITE_BOARDS, ...REGIONAL_ISOLVED_BOARDS]) expect(regionPlace(b.place), b.employer).not.toBeNull()
    expect(REGIONAL_WORKDAY_BOARDS.some((b) => b.employer === 'PwC' && b.searchText === 'Louisville')).toBe(true)
  })
})

describe('region coverage meter', () => {
  it('names every region town as rows store it', () => {
    expect(REGION_TOWN_NAMES.KY).toContain('Louisville')
    expect(REGION_TOWN_NAMES.KY).toContain('St. Matthews')
    expect(REGION_TOWN_NAMES.IN).toContain('New Albany')
    expect(new Set(REGION_TOWN_NAMES.KY).size).toBe(REGION_TOWN_NAMES.KY.length)
  })

  it('measures held jobs against the larger of the working estimate and the measured floor', () => {
    const at = new Date('2026-12-21T00:00:00Z')
    const rows = [
      { employer: 'Norton Healthcare', regionSiteJobs: 600, regionHeld: 500, measuredAt: at },
      { employer: 'PwC', regionSiteJobs: 40, regionHeld: 5, measuredAt: at },
      { employer: 'PwC', regionSiteJobs: 10, regionHeld: 12, measuredAt: at },
    ]
    const r = summarizeRegionCoverage(rows, 3000, 5800)
    expect(r.sites).toEqual({ boards: 3, siteJobs: 650, held: 515, share: 515 / 650 })
    expect(r.heldFromReadSites).toBe(517)
    expect(r.estimatedOpenings).toBe(5800) // floor 650 + (3000 - 517) = 3133
    expect(r.share).toBeCloseTo(3000 / 5800)
    expect(r.under).toEqual([{ employer: 'PwC', siteJobs: 50, held: 15 }])
    expect(r.measuredAt).toEqual(at)
    expect(summarizeRegionCoverage(rows, 7000, 5800).estimatedOpenings).toBe(650 + 7000 - 517)
  })
})
