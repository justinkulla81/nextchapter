import { describe, it, expect } from 'vitest'
import {
  boardComparison, boardRoot, cavunoJobPage, getroJobPage, jboardJobPage, jboardJobUrls, jobSitemapsFromIndex, slugify, getroJobTotal, getroSitemapEmployers, identifyJobSystem, nameFromSlug, parseStates, sitemapLocs,
} from '@/lib/vision/competitor-boards-core'

const page = (state: unknown) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { initialState: state } } })}</script></html>`

describe('boardRoot', () => {
  it('keeps the scheme and host only', () => {
    expect(boardRoot('https://jobs.FlintAndGenesee.org/jobs?x=1')).toBe('https://jobs.flintandgenesee.org')
    expect(boardRoot('jobs.example.org')).toBe('https://jobs.example.org')
    expect(boardRoot('not a url')).toBeNull()
    expect(boardRoot('')).toBeNull()
  })
})

describe('Getro pages', () => {
  const root = 'https://jobs.flintandgenesee.org'
  const xml = `<urlset>
    <url><loc>${root}/jobs</loc></url>
    <url><loc>${root}/companies</loc></url>
    <url><loc>${root}/companies/ace-saginaw-paving</loc></url>
    <url><loc>${root}/companies/health-alliance-plan-2</loc></url>
    <url><loc>${root}/companies/health-alliance-plan-2/jobs/92583454-registered-nurse</loc></url>
    <url><loc>${root}/companies/health-alliance-plan-2/jobs/92104328-respiratory-therapist</loc></url>
    <url><loc>https://elsewhere.org/companies/x</loc></url>
  </urlset>`

  it('lists each employer once, with its job pages', () => {
    expect(sitemapLocs(xml)).toHaveLength(7)
    const e = getroSitemapEmployers(xml, root)
    expect(e.map((x) => [x.slug, x.jobUrls.length])).toEqual([['ace-saginaw-paving', 0], ['health-alliance-plan-2', 2]])
  })

  it('reads the job total and a job page', () => {
    expect(getroJobTotal(page({ jobs: { total: 597, found: [] } }))).toBe(597)
    expect(getroJobTotal('<html></html>')).toBeNull()
    const job = page({ jobs: { currentJob: { url: 'https://jobs.smartrecruiters.com/HenryFordHealth1/3743990015118414', organization: { name: 'Health Alliance Plan', domain: 'hap.org' } } } })
    expect(getroJobPage(job)).toEqual({ applyUrl: 'https://jobs.smartrecruiters.com/HenryFordHealth1/3743990015118414', employer: 'Health Alliance Plan', domain: 'hap.org' })
    expect(getroJobPage(page({ jobs: { currentJob: null } }))).toBeNull()
  })

  it('makes a name from a slug', () => {
    expect(nameFromSlug('health-alliance-plan-2')).toBe('Health Alliance Plan')
  })
})

describe('identifyJobSystem', () => {
  it('reads the employer board on each system', () => {
    expect(identifyJobSystem('https://henryford.wd1.myworkdayjobs.com/en-US/HFH/job/Detroit/RN_R123')).toEqual({ system: 'workday', key: 'henryford.wd1|HFH' })
    expect(identifyJobSystem('https://acme.wd5.myworkdayjobs.com/External/job/x')).toEqual({ system: 'workday', key: 'acme.wd5|External' })
    expect(identifyJobSystem('https://job-boards.greenhouse.io/Acme/jobs/123')).toEqual({ system: 'greenhouse', key: 'acme' })
    expect(identifyJobSystem('https://boards.greenhouse.io/embed/job_app?for=acme&token=1')).toEqual({ system: 'greenhouse', key: 'acme' })
    expect(identifyJobSystem('https://jobs.lever.co/acme/abc-123')).toEqual({ system: 'lever', key: 'acme' })
    expect(identifyJobSystem('https://jobs.ashbyhq.com/Acme%20Co/abc')).toEqual({ system: 'ashby', key: 'Acme Co' })
    expect(identifyJobSystem('https://jobs.smartrecruiters.com/HenryFordHealth1/3743990015118414')).toEqual({ system: 'smartrecruiters', key: 'HenryFordHealth1' })
    expect(identifyJobSystem('https://recruiting2.ultipro.com/ABC1000ABC/JobBoard/663d4f38-ed08/OpportunityDetail?opportunityId=1')).toEqual({ system: 'ukg', key: 'recruiting2.ultipro.com|ABC1000ABC|663d4f38-ed08' })
    expect(identifyJobSystem('https://hcun.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/55')).toEqual({ system: 'oracle', key: 'hcun.fa.us2.oraclecloud.com|CX_1' })
    expect(identifyJobSystem('https://careers-acme.icims.com/jobs/1/x/job')).toEqual({ system: 'icims', key: 'careers-acme.icims.com' })
    expect(identifyJobSystem('https://careers.umich.edu/job_detail/286562/x')).toEqual({ system: 'careersite', key: 'careers.umich.edu' })
    expect(identifyJobSystem('https://careers.choa.org/us/en/job/R-36671')).toEqual({ system: 'careersite', key: 'careers.choa.org' })
    expect(identifyJobSystem('https://www.linkedin.com/jobs/view/1')).toEqual({ system: 'other', key: 'www.linkedin.com' })
    expect(identifyJobSystem('https://talent.careersnwa.com/companies/x/jobs/1', ['talent.careersnwa.com'])).toEqual({ system: 'other', key: 'talent.careersnwa.com' })
    expect(identifyJobSystem('https://workforcenow.adp.com/mascsr/default/x')).toEqual({ system: 'other', key: 'workforcenow.adp.com' })
    expect(identifyJobSystem('https://wd5.myworkdaysite.com/en-US/recruiting/acme/External/job/x')).toEqual({ system: 'workday', key: 'acme.wd5|External' })
    expect(identifyJobSystem('https://illinois.csod.com/ux/ats/careersite/1/home/requisition/18631?c=illinois')).toEqual({ system: 'csod', key: 'illinois.csod.com|illinois|1' })
    expect(identifyJobSystem('nonsense')).toBeNull()
    expect(identifyJobSystem(null)).toBeNull()
  })
})

describe('parseStates', () => {
  it('keeps two-letter state codes', () => {
    expect(parseStates('mi, OH / xx Michigan')).toEqual(['MI', 'OH'])
  })
})

describe('Cavuno and JBoard pages', () => {
  const ld = (name: string) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'JobPosting', hiringOrganization: { '@type': 'Organization', name } })}</script>`

  it('finds the job sitemaps in the index', () => {
    const cav = '<sitemapindex><sitemap><loc>https://www.b.org/sitemap/marketing.xml</loc></sitemap><sitemap><loc>https://www.b.org/sitemap/jobs-details.xml</loc></sitemap></sitemapindex>'
    expect(jobSitemapsFromIndex('CAVUNO', cav)).toEqual(['https://www.b.org/sitemap/jobs-details.xml'])
    const jb = '<sitemapindex><sitemap><loc>https://kc.org/sitemap-general.xml</loc></sitemap><sitemap><loc>https://kc.org/sitemap-jobs-1.xml</loc></sitemap><sitemap><loc>https://kc.org/sitemap-jobs-2.xml</loc></sitemap><sitemap><loc>https://kc.org/sitemap-companies-1.xml</loc></sitemap></sitemapindex>'
    expect(jobSitemapsFromIndex('JBOARD', jb)).toEqual(['https://kc.org/sitemap-jobs-1.xml', 'https://kc.org/sitemap-jobs-2.xml'])
    const gt = '<sitemapindex><sitemap><loc>https://j.org/sitemap_main.xml</loc></sitemap><sitemap><loc>https://j.org/sitemap_companies.xml</loc></sitemap><sitemap><loc>https://j.org/sitemap_jobs1.xml</loc></sitemap></sitemapindex>'
    expect(jobSitemapsFromIndex('GETRO', gt)).toEqual(['https://j.org/sitemap_companies.xml', 'https://j.org/sitemap_jobs1.xml'])
    expect(jboardJobUrls('<urlset><url><loc>https://kc.org/jobs/148997000-case-manager</loc></url><url><loc>https://kc.org/jobs</loc></url></urlset>', 'https://kc.org')).toEqual(['https://kc.org/jobs/148997000-case-manager'])
  })

  it('reads the original link and the employer from a Cavuno job page', () => {
    const html = `${ld('1X')}<script>$R[1]={applicationUrl:"https://jobs.ashbyhq.com/1x/69ff/application",title:"x"}</script>`
    expect(cavunoJobPage(html)).toEqual({ applyUrl: 'https://jobs.ashbyhq.com/1x/69ff/application', employer: '1X', domain: null })
  })

  it("reads the job's own apply_to on a JBoard page, not a related job's", () => {
    const html = `<script>var related = {"apply_to":"https:\\/\\/other.example\\/x"}</script>${ld('Johnson County, KS')}<script>window.job = {"id":1,"apply_by":"by_link","apply_to":"https:\\/\\/careers-jocogov.icims.com\\/jobs\\/3020\\/job"};</script>`
    expect(jboardJobPage(html)).toEqual({ applyUrl: 'https://careers-jocogov.icims.com/jobs/3020/job', employer: 'Johnson County, KS', domain: null })
    expect(jboardJobPage('<html></html>')).toBeNull()
  })

  it('slugifies an employer name', () => {
    expect(slugify('Johnson County, KS')).toBe('johnson-county-ks')
  })
})

describe('boardComparison', () => {
  const byState = new Map([['OH', 8000], ['MI', 4000], ['TX', 20000]])
  const rows = [
    { companyId: 'a', state: 'OH', count: 50 }, { companyId: 'a', state: 'TX', count: 70 }, { companyId: 'b', state: 'OH', count: 5 },
    { companyId: 'c', state: 'OH', count: 9 },
  ]
  it("counts our jobs in the board's states and those from its employers", () => {
    expect(boardComparison(['OH', 'MI'], byState, new Set(['a', 'b']), rows)).toEqual({ ourJobCount: 12000, ourEmployerJobCount: 55 })
  })
  it('counts the whole country for a national board', () => {
    expect(boardComparison([], byState, new Set(['a']), rows)).toEqual({ ourJobCount: 32000, ourEmployerJobCount: 120 })
  })
})
