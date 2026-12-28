import { describe, expect, it } from 'vitest'
import {
  APPLITRACK_GROUPS, appliTrackEmploymentType, appliTrackGroupOf, appliTrackJobUrl, appliTrackKeyOf, appliTrackSkip, parseAppliTrackList,
} from '@/lib/jobs/applitrack-rules'
import { APPLITRACK_DISTRICTS } from '@/lib/jobs/applitrack-districts'

const w = (html: string) => html.match(/[\s\S]{1,200}/g)!.map((c) => `document.write('${c.replace(/'/g, "\\'")}');`).join('\n')

const list = w(`<div id='AppliTrackListContent'><ul class='postingsList' id='p1426_'><table class='title'><tr><td id='wrapword' style='x'>Coordinator Math - Secondary</td><td> JobID: 1426</td></tr></table>
<li><span class='label'>Position Type:</span><br/><span class='normal'>Academic Services/</span><span class='normal'>Academic Coordinator</span></li>
<li><span class="label" >Date Posted:</span><br/><span class="normal">11/10/2026</span></li>
<li><span class="label" >Location:</span><br/><span class="normal">Campus To Be Determined</span></li>
<span id='DescriptionText1426_' style='display:none'><span class="normal"><p>Lead the district's secondary math program. Full-time.</p></span></span></ul>
<ul class='postingsList' id='p2968_'><table class='title'><tr><td id='wrapword'>Building Substitute Teachers</td></tr></table>
<li><span class='label'>Position Type:</span><br/><span class='normal'>Substitute/</span><span class='normal'>Substitute Teacher</span></li></ul></div>`)

describe('AppliTrack rules', () => {
  it('reads every posting in a district list', () => {
    const { postings, complete } = parseAppliTrackList(list)
    expect(complete).toBe(true)
    expect(postings.map((p) => p.id)).toEqual(['1426', '2968'])
    const p = postings[0]
    expect(p.title).toBe('Coordinator Math - Secondary')
    expect(p.positionType).toBe('Academic Services / Academic Coordinator')
    expect(p.postedAt?.toISOString()).toBe('2026-11-10T00:00:00.000Z')
    expect(p.building).toBe('Campus To Be Determined')
    expect(p.description).toContain("secondary math program")
    expect(appliTrackEmploymentType(p.title, p.description)).toBe('full_time')
  })

  it('calls a response without the list incomplete', () => {
    expect(parseAppliTrackList('<html>error</html>').complete).toBe(false)
  })

  it('skips substitutes, coaching stipends and internal-only calls', () => {
    expect(appliTrackSkip({ title: 'Building Substitute Teachers', positionType: 'Substitute / Substitute Teacher' })).toBe(true)
    expect(appliTrackSkip({ title: 'Winter Athletic Coaches', positionType: 'Athletics / Coaching' })).toBe(true)
    expect(appliTrackSkip({ title: 'Development Coordinator', positionType: 'Co-Curricular Coach / Advisor' })).toBe(true)
    expect(appliTrackSkip({ title: 'TEAM Mentor (Internal Torrington Teachers Only)', positionType: 'Teaching' })).toBe(true)
    expect(appliTrackSkip({ title: 'Director of Payroll Services', positionType: 'Administrative / Managerial' })).toBe(false)
  })

  it("matches the crawler's urls whatever the slug's casing", () => {
    const url = appliTrackJobUrl('Gwinnett', '104942')
    expect(url).toBe('https://www.applitrack.com/Gwinnett/onlineapp/default.aspx?AppliTrackJobId=104942&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1')
    expect(appliTrackKeyOf(url)).toBe('gwinnett#104942')
  })

  it('puts every district in one group, with a US home and no repeats', () => {
    const slugs = APPLITRACK_DISTRICTS.map((d) => d.slug.toLowerCase())
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const d of APPLITRACK_DISTRICTS) {
      expect(d.home).toMatch(/(^|, )[A-Z]{2}$/)
      expect(appliTrackGroupOf(d.slug)).toBeLessThan(APPLITRACK_GROUPS)
    }
    const sizes = Array.from({ length: APPLITRACK_GROUPS }, (_, g) => APPLITRACK_DISTRICTS.filter((d) => appliTrackGroupOf(d.slug) === g).length)
    expect(Math.min(...sizes)).toBeGreaterThan(40)
  })
})
