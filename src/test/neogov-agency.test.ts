import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  listNeogovAgency, neogovAgencyDetail, neogovAgencyJobUrl, neogovAgencyListUrl, parseNeogovAgencyList, type NeogovAgencyBoard,
} from '@/lib/jobs/regional-ats-core'
import { neogovPlace, REGIONAL_NEOGOV_AGENCY_BOARDS, REGIONAL_NEOGOV_BOARDS } from '@/lib/jobs/regional-employer-boards'

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')
const LIST = fixture('neogov-agency-list.html') // two of Louisville Metro's jobs as the agency page lists them (2026-12-29)
const EMPTY = fixture('neogov-agency-list-empty.html') // the page after the last
const metro: NeogovAgencyBoard = { agency: 'louisvilleky', employer: 'Louisville Metro Government', place: 'Louisville, KY' }
const far = Date.now() + 60_000

describe('NEOGOV agency list', () => {
  it('reads each job, its place and schedule, and the agency total', () => {
    const parsed = parseNeogovAgencyList(LIST, 'louisvilleky')
    expect(parsed?.total).toBe(2)
    expect(parsed?.jobs).toEqual([
      { id: '5537414', slug: 'phlebotomist-fhc', title: 'Phlebotomist (FHC)', location: 'KY 40212, KY', schedule: 'Full_Time - $17.52 Hourly' },
      { id: '1010153', slug: 'intern', title: 'INTERN', location: 'LOUISVILLE, KY', schedule: 'Part_Time' },
    ])
  })

  it('takes the page after the last as an empty list, and a page that is not a list as unreadable', () => {
    expect(parseNeogovAgencyList(EMPTY, 'louisvilleky')).toEqual({ jobs: [], total: 0 })
    expect(parseNeogovAgencyList('<html>Service unavailable</html>', 'louisvilleky')).toBeNull()
    // Another agency's links are not this board's jobs.
    expect(parseNeogovAgencyList(LIST, 'louisvillemsd')?.jobs).toEqual([])
  })

  it('reads pages until one adds nothing, and is complete only at the agency total', async () => {
    const pages: Record<string, string> = { [neogovAgencyListUrl('louisvilleky', 1)]: LIST, [neogovAgencyListUrl('louisvilleky', 2)]: LIST }
    const get = async (url: string) => pages[url] ?? null
    const r = await listNeogovAgency(metro, far, get, 0)
    expect(r.complete).toBe(true)
    expect(r.posts.map((p) => p.key)).toEqual(['5537414/phlebotomist-fhc', '1010153/intern'])
    expect(neogovAgencyJobUrl('louisvilleky', r.posts[0].key)).toBe('https://www.governmentjobs.com/careers/louisvilleky/jobs/5537414/phlebotomist-fhc')
  })

  it('never calls a short or failed read complete (so no row is archived)', async () => {
    const short = LIST.replace('<span id="job-postings-number">2</span>', '<span id="job-postings-number">39</span>')
    const shortGet = async (url: string) => (url.endsWith('page=1') ? short : EMPTY)
    expect((await listNeogovAgency(metro, far, shortGet, 0)).complete).toBe(false)
    const failGet = async (url: string) => (url.endsWith('page=1') ? LIST : null)
    expect((await listNeogovAgency(metro, far, failGet, 0)).complete).toBe(false)
    expect(await listNeogovAgency(metro, far, async () => null, 0)).toEqual({ posts: [], complete: false })
  })

  it('reads a job page under the board employer, at the region town', async () => {
    const page = '<script type="application/ld&#x2B;json">{"@type":"JobPosting","title":"Phlebotomist (FHC)","hiringOrganization":{"name":"Louisville Metro Government"},"jobLocation":{"address":{"addressLocality":"KY 40212, KY","addressRegion":"KY"}},"employmentType":"FULL_TIME","description":"Collects blood specimens."}</script>'
    const post = { key: '5537414/phlebotomist-fhc', title: 'Phlebotomist (FHC)', data: { id: '5537414', slug: 'phlebotomist-fhc', title: 'Phlebotomist (FHC)', location: 'KY 40212, KY', schedule: 'Full_Time' } }
    const p = await neogovAgencyDetail(metro, post, 'Louisville, KY', async (url) => (url === neogovAgencyJobUrl('louisvilleky', post.key) ? page : null))
    expect(p).toMatchObject({ title: 'Phlebotomist (FHC)', employer: 'Louisville Metro Government', location: 'Louisville, KY', employmentType: 'full_time' })
    expect(await neogovAgencyDetail(metro, post, 'Louisville, KY', async () => null)).toBeNull()
  })
})

describe('NEOGOV boards and place', () => {
  it('reads Louisville Metro and MSD by agency page, and no place search', () => {
    expect(REGIONAL_NEOGOV_AGENCY_BOARDS.map((b) => b.agency)).toEqual(['louisvilleky', 'louisvillemsd'])
    expect(REGIONAL_NEOGOV_AGENCY_BOARDS.every((b) => b.public)).toBe(true)
    expect(REGIONAL_NEOGOV_BOARDS).toEqual([])
  })

  it('places Louisville ZIP codes and region towns, and nothing outside the region', () => {
    expect(neogovPlace('KY 40212, KY')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(neogovPlace('LOUISVILLE, KY')).toEqual({ city: 'Louisville', state: 'KY' })
    expect(neogovPlace('Jeffersonville, IN')).toEqual({ city: 'Jeffersonville', state: 'IN' })
    for (const away of ['BWI Airport, MD', 'Linthicum, MD 21090', 'Baltimore, MD', 'Frankfort, KY 40601', 'Lexington, KY 40507', 'Louisville, CO', 'Louisville, OH 44641', 'MD 40212, MD']) {
      expect(neogovPlace(away)).toBeNull()
    }
  })
})

describe('NEOGOV relay runner', () => {
  it('collects one agency’s job links and only the JSON-LD of a job page', async () => {
    const { compact, jobKeys, ldBlocks } = await import('../../scripts/neogov-relay/run.mjs')
    const link = 'href="/careers/louisvilleky/jobs/(\\d+)/([^"?#]+)"'
    expect(jobKeys(LIST, link)).toEqual(['5537414/phlebotomist-fhc', '1010153/intern'])
    // The compacted page the runner sends parses the same.
    expect(parseNeogovAgencyList(compact(LIST), 'louisvilleky')).toEqual(parseNeogovAgencyList(LIST, 'louisvilleky'))
    expect(parseNeogovAgencyList(compact(EMPTY), 'louisvilleky')).toEqual({ jobs: [], total: 0 })
    const page = '<html><body><p>big page</p><script type="application/ld&#x2B;json">{"@type":"JobPosting"}</script><script>x()</script></body></html>'
    expect(ldBlocks(page)).toBe('<script type="application/ld&#x2B;json">{"@type":"JobPosting"}</script>')
  })
})
