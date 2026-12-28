import { afterEach, describe, expect, it, vi } from 'vitest'
import { judgeInRegion, regionalTitleLevel } from '@/lib/jobs/regional-screen'
import { parseJobPostingLd, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { screenImportedJob } from '@/lib/jobs/import-screen'
import { kepsWorth, GOV_KEPS_BOARDS } from '@/lib/jobs/gov-keps-core'
import { adpExternalId, adpListDone, adpLocations, adpUrl, listAdp, parseNeogovSearch } from '@/lib/jobs/regional-ats-core'
import { neogovPlace } from '@/lib/jobs/regional-employer-boards'
import { joaToKept, searchCredentials, searchToJoa, type HistoricJoa } from '@/lib/jobs/usajobs-board-core'

const now = new Date('2026-12-11T00:00:00Z')
const job = (title: string, location: string, extra: Partial<FeedPosting> = {}): FeedPosting => ({
  title, employer: 'Jefferson County Schools', location, state: 'KY', description: 'Certified position.', postedAt: new Date('2026-12-01'),
  employmentType: null, salaryMin: null, salaryMax: null, ...extra,
})

describe('regional screen: teachers and faculty (bachelor\'s or more) come in', () => {
  it.each([
    ['Elementary Teacher', 'EARLY_IC'],
    ['8th Grade Math Teacher – Meyzeek Middle School (2026-2027) - JOB ID 41404', 'EARLY_IC'],
    ['ECE (LBD) Teacher - Valley High School (2026-2027)', 'EARLY_IC'],
    ['Elementary School Counselor - Eisenhower', 'EARLY_IC'],
    ['Social Studies Position - Bullitt East HS (2026-2027) (15425)', 'EARLY_IC'],
    ['Regional Academic Coach (Elementary School) - Zone 1', 'EARLY_IC'],
    ['Assistant Professor of Nursing', 'MID_IC'],
    ['Associate Professor - Biology', 'MID_IC'],
    ['Lecturer in Accounting', 'EARLY_IC'],
    ['Police Performance Auditor', 'EARLY_IC'],
    ['PHYSICIAN (FHC) - Full-time and Part-time positions', 'MID_IC'],
  ])('%s', (title, level) => {
    expect(regionalTitleLevel(title)).toBe(level)
  })

  it.each([
    'Substitute Teacher', 'Teacher Aide', 'Instructional Assistant', 'Adjunct Instructor - English', 'Part Time Support Teacher',
    'Swim Instructor', 'Fitness Instructor', 'Child Care Teacher', 'Infant Teacher', 'Police Officer Lateral Entry (August 2027)',
    'Police Recruit (August 2027 Academy)', 'Visiting Assistant Professor',
  ])('keeps out %s', (title) => {
    expect(regionalTitleLevel(title)).toBeNull()
  })
})

describe('judgeInRegion: the regional screen only for a job in a region town', () => {
  it('lets a Louisville teacher in, and (Phase 1, 2026-12-19) a Lexington teacher through the import screen', () => {
    expect(screenImportedJob('Elementary Teacher', 'Louisville, KY').keep).toBe(true)
    const lou = judgeInRegion(job('Elementary Teacher', 'Louisville, KY'), now)
    expect(lou.keep && lou.level).toBe('EARLY_IC')
    expect(judgeInRegion(job('Elementary Teacher', 'Lexington, KY'), now).keep).toBe(true)
  })
})

describe('KEPS: region districts are fetched for teaching titles', () => {
  const b = GOV_KEPS_BOARDS[0]
  const post = (title: string, district: string) => ({ key: '1', title, data: { category: '', posted: '', grade: '', district, school: '', subject: '' } })
  it('fetches teachers statewide since Phase 1 (2026-12-19), never aides', () => {
    expect(kepsWorth('Math Teacher', b, post('Math Teacher', 'Jefferson County'))).toBe(true)
    expect(kepsWorth('Math Teacher', b, post('Math Teacher', 'Fayette County'))).toBe(true)
    expect(kepsWorth('Teacher Aide', b, post('Teacher Aide', 'Jefferson County'))).toBe(false)
  })
})

describe('NEOGOV', () => {
  it('reads JSON-LD whose type has an encoded plus', () => {
    const page = '<script type="application/ld&#x2B;json">{"@type":"JobPosting","title":"Project Manager I","hiringOrganization":{"name":"Louisville Metro Government"},"jobLocation":{"address":{"addressLocality":"KY 40202, KY","addressRegion":"KY"}},"employmentType":"FULL_TIME"}</script>'
    const p = parseJobPostingLd(page)
    expect(p?.title).toBe('Project Manager I')
    expect(p?.employer).toBe('Louisville Metro Government')
    expect(p?.employmentType).toBe('full_time')
  })

  it('parses the place search and places a Louisville ZIP', () => {
    const html = `<li class="job-item" data-job-id="5573918-0" data-job-isfeatured="False" data-job-title="Project Manager I" data-job-category="X" data-job-employer="Louisville Metro Government">
      <a class="job-details-link" href="/jobs/5573918-0/project-manager-i">Project Manager I</a>
      <div class="primaryInfo job-organization">Louisville Metro Government</div>
      <div class="primaryInfo"><span class="job-location">KY 40202, KY</span></div>
      <div class="primaryInfo">
        Full_Time  | $71,988.80 Annually  | Closes in 6 days
      </div></li>`
    const [j] = parseNeogovSearch(html)
    expect(j).toMatchObject({ id: '5573918-0', slug: 'project-manager-i', title: 'Project Manager I', employer: 'Louisville Metro Government', location: 'KY 40202, KY' })
    expect(j.schedule).toMatch(/^Full_Time/)
    expect(neogovPlace(j.location)).toEqual({ city: 'Louisville', state: 'KY' })
    expect(neogovPlace('Frankfort, KY 40601')).toBeNull()
    expect(neogovPlace('Jeffersonville, IN')).toEqual({ city: 'Jeffersonville', state: 'IN' })
  })
})

describe('ADP Workforce Now', () => {
  const j = {
    itemID: '9205266440722_8', requisitionTitle: 'Commercial Loan Officer',
    requisitionLocations: [{ address: { cityName: 'Louisville', countrySubdivisionLevel1: { codeValue: 'KY' } } }],
    customFieldGroup: { stringFields: [{ nameCode: { codeValue: 'ExternalJobID' }, stringValue: '668944' }] },
  }
  it('builds the career center url the crawler stores', () => {
    expect(adpExternalId(j)).toBe('668944')
    expect(adpLocations(j)).toEqual(['Louisville, KY'])
    expect(adpUrl({ cid: 'abc', employer: 'X', place: 'Louisville, KY' }, '668944')).toBe(
      'https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=abc&ccId=19000101_000001&lang=en_US&jobId=668944')
  })

  // ADP serves about 20 jobs a page whatever $top asks for: Grade A Auto Parts (36 jobs) came back as 19 and 17 on 2026-12-28.
  it('pages 20 at a time until the board total, not stopping at a page shorter than 100', () => {
    expect(adpListDone(0, 19, 36)).toBe(false)
    expect(adpListDone(20, 17, 36)).toBe(true)
    expect(adpListDone(0, 11, 11)).toBe(true)
    expect(adpListDone(40, 0, 125)).toBe(true)
    expect(adpListDone(0, 20, undefined)).toBe(false)
    expect(adpListDone(20, 7, undefined)).toBe(true)
  })

  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
  it('reads every job of a board longer than one page, each once', async () => {
    const all = Array.from({ length: 36 }, (_, i) => ({
      itemID: `item${i}`, requisitionTitle: `Job ${i}`,
      customFieldGroup: { stringFields: [{ nameCode: { codeValue: 'ExternalJobID' }, stringValue: String(1000 + i) }] },
    }))
    // Pages as ADP serves them (19, then the rest), with one row repeated across pages: it is kept once.
    const pages: Record<string, typeof all> = { '0': all.slice(0, 19), '20': [all[18], ...all.slice(19)] }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const skip = /\$skip=(\d+)/.exec(url)?.[1] ?? '0'
      expect(url).toContain('$top=20')
      return new Response(JSON.stringify({ jobRequisitions: pages[skip] ?? [], meta: { totalNumber: 36 } }), { status: 200 })
    }))
    vi.useFakeTimers()
    const run = listAdp({ cid: 'abc', employer: 'Grade A Auto Parts', place: 'Louisville, KY' }, Date.now() + 60_000)
    await vi.runAllTimersAsync()
    const { posts, complete } = await run
    expect(complete).toBe(true)
    expect(posts).toHaveLength(36)
    expect(new Set(posts.map((p) => p.key)).size).toBe(36)
  })
})

describe('USAJOBS', () => {
  it('uses the Search API only with both the key and the email', () => {
    expect(searchCredentials({})).toBeNull()
    expect(searchCredentials({ USAJOBS_API_KEY: 'k' })).toBeNull()
    expect(searchCredentials({ USAJOBS_API_KEY: 'k', USAJOBS_USER_AGENT: 'a@example.com' })).toEqual({ key: 'k', email: 'a@example.com' })
  })

  it('maps a Search API result and keeps its text', () => {
    const m = searchToJoa({
      MatchedObjectId: '803331300',
      MatchedObjectDescriptor: {
        PositionID: 'VA-26-1', PositionTitle: 'Social Worker', OrganizationName: 'Veterans Health Administration', DepartmentName: 'Department of Veterans Affairs',
        PositionLocation: [{ CityName: 'Louisville, Kentucky', CountrySubDivisionCode: 'Kentucky', CountryCode: 'US' }],
        JobGrade: [{ Code: 'GS' }], PositionSchedule: [{ Name: 'Full-time' }],
        PositionRemuneration: [{ MinimumRange: '70000', MaximumRange: '90000', RateIntervalCode: 'PA' }],
        PublicationStartDate: '2026-12-01T00:00:00', ApplicationCloseDate: '2999-01-01T23:59:59',
        UserArea: { Details: { JobSummary: '<p>Serve veterans.</p>', LowGrade: '11', HighGrade: '11', Education: 'A master\'s degree in social work.' } },
      },
    })
    expect(m?.joa.positionlocations?.[0]).toMatchObject({ positionLocationCity: 'Louisville', positionLocationState: 'Kentucky' })
    expect(m?.text).toContain("master's degree")
    const v = joaToKept(m!.joa, now, m!.text)
    // The import screen leaves "Social Worker" out; in Louisville the regional screen lets the full-time job in.
    expect(v.keep).toBe(true)
    if (v.keep) {
      expect(v.kept.url).toBe('https://www.usajobs.gov/job/803331300')
      expect(v.kept.posting.description).toContain('Serve veterans.')
    }
  })

  it('takes a federal social worker outside the region through the import screen (Phase 1, 2026-12-19)', () => {
    const joa: HistoricJoa = {
      usajobsControlNumber: 1, positionTitle: 'Social Worker', positionOpeningStatus: 'Accepting applications', positionCloseDate: '2999-01-01',
      workSchedule: 'Full-time', hiringpaths: [{ hiringPath: 'The public' }],
      positionlocations: [{ positionLocationCity: 'Denver', positionLocationState: 'Colorado', positionLocationCountry: 'United States' }],
    }
    expect(joaToKept(joa, now).keep).toBe(true)
  })
})
