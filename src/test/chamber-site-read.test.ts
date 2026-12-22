import { describe, expect, it } from 'vitest'
import { choosePages, looksBlocked, pageLinks, readMembers, readSite, robotsAllowsPath } from '@/lib/chambers/site-read'

const home = `<html><head><title>One Springfield – Metro Chamber of Commerce &amp; Economic Development Organization</title>
<script src="https://springfield.growthzoneapp.com/widget.js"></script></head><body>
<nav><a href="/membership/">Membership</a><a href="/talent-workforce/">Talent &amp; Workforce</a><a href="/rfps/">RFPs</a>
<a href="https://members.springfield.org/investordirectory">Member Directory</a><a href="https://www.makemymove.com/springfield">Move here</a></nav>
<p>We represent more than 1,850 member businesses. Our 2026 Member Guide is out.</p>
<p>Living in Springfield is great. Explore available sites with our property locator.</p></body></html>`
const workforce = `<html><body><h1>Talent</h1><p>We partner with SpringfieldWorks, the local workforce board, on rapid response when an employer has layoffs.</p>
<p>Our region is preparing for AI and the future of work with reskilling programs.</p>
<p>In 2025 the chamber was awarded a $2.5 million grant from the Department of Labor for workforce training.</p></body></html>`
const rfps = `<html><body><h2>Talent attraction marketing campaign</h2><p>We seek proposals.</p><a class="btn" href="/uploads/rfp-talent.pdf">Download RFP</a>
<h2>Managed IT Services</h2><a href="/uploads/rfp-it.pdf"><span>Download RFP</span></a></body></html>`

describe('chamber website reader', () => {
  it('picks membership, a workforce page and the RFP page from the home page, never the member directory', () => {
    const p = choosePages('https://springfield.org/', pageLinks(home, 'https://springfield.org/'))
    expect(p).toEqual({ about: 'https://springfield.org/membership/', focus: 'https://springfield.org/talent-workforce/', rfp: 'https://springfield.org/rfps/' })
  })

  it('reads members, software, talent tools, workforce, attraction, themes, RFPs and awards with the phrase and page', () => {
    const s = readSite({
      pages: [{ url: 'https://springfield.org/', html: home }, { url: 'https://springfield.org/talent-workforce/', html: workforce }, { url: 'https://springfield.org/rfps/', html: rfps }],
      boards: [{ name: 'Springfield Workforce Development Board', knownAs: 'SpringfieldWorks', domain: 'springfieldworks.org' }],
    })
    expect(s.members).toMatchObject({ count: 1850, page: 'https://springfield.org/' })
    expect(s.software.map((x) => x.vendor)).toEqual(['GrowthZone / ChamberMaster'])
    expect(s.talentVendors.map((x) => x.vendor)).toEqual(['MakeMyMove'])
    expect(s.workforce).toMatchObject({ level: 'board', page: 'https://springfield.org/talent-workforce/' })
    expect(s.workforce!.phrase).toMatch(/SpringfieldWorks/)
    expect(s.runsEdo!.phrase).toMatch(/Chamber of Commerce & Economic Development/)
    expect(s.talentAttraction!.phrase).toMatch(/Talent attraction|Living in Springfield/)
    expect(s.themes.ai!.phrase).toMatch(/future of work/)
    expect(s.themes.unemployment!.phrase).toMatch(/layoffs/)
    expect(s.rfps.map((r) => [r.title, r.related])).toEqual([['Talent attraction marketing campaign (RFP)', true], ['Managed IT Services (RFP)', false]])
    expect(s.awards[0]).toMatchObject({ amount: 2_500_000, related: true })
  })

  it('does not take a year or a price for a member count', () => {
    expect(readMembers([{ url: 'u', text: 'Join the 2026 members list. $350 membership. Member benefits.' }])).toBeNull()
    expect(readMembers([{ url: 'u', text: 'a network of over 900 businesses' }])!.count).toBe(900)
    expect(readMembers([{ url: 'u', text: 'talent development organization in Iowa with more than 400 Investors and 7,200 Regional Chamber Members – all united' }])!.count).toBe(7200)
  })

  it('obeys robots.txt, including a group that names us', () => {
    expect(robotsAllowsPath('User-agent: *\nDisallow: /wp/wp-admin/', '/membership/')).toBe(true)
    expect(robotsAllowsPath('User-agent: *\nDisallow: /', '/')).toBe(false)
    expect(robotsAllowsPath('User-agent: *\nDisallow: /\nAllow: /about', '/about')).toBe(true)
    expect(robotsAllowsPath('User-agent: NextChapter\nDisallow: /\n\nUser-agent: *\nDisallow:', '/')).toBe(false)
    expect(robotsAllowsPath('User-agent: Googlebot\nDisallow: /', '/')).toBe(true)
  })

  it('treats a challenge page or a 403 as blocked', () => {
    expect(looksBlocked(403, '')).toBe(true)
    expect(looksBlocked(200, '<html><title>Just a moment...</title></html>')).toBe(true)
    expect(looksBlocked(200, home)).toBe(false)
  })
})

describe('chamber website reader: false positives seen on real chamber sites', () => {
  const read = (text: string) => readSite({ pages: [{ url: 'https://x.org/', html: `<p>${text}</p>` }] })
  it('board members are not member organizations', () => {
    expect(readMembers([{ url: 'u', text: 'driven by more than 100 members of the Board of Directors' }])).toBeNull()
  })
  it('an AI accessibility widget is not talk about AI and work; living in the park is not talent attraction', () => {
    expect(read('This website utilizes an AI-based application to improve accessibility.').themes.ai).toBeNull()
    expect(read('Preparing our workforce for AI.').themes.ai).not.toBeNull()
    expect(read('Staff made contact with every individual living in the park.').talentAttraction).toBeNull()
  })
  it('a menu item is not an RFP; a named one is', () => {
    const r = read(`<a href="/rfps">Careers &amp; RFP's</a><a href="/rfp1">Open RFP for Detroit Area Talent Fund Data Evaluation</a>`).rfps
    expect(r.map((x) => [x.title, x.related])).toEqual([['Open RFP for Detroit Area Talent Fund Data Evaluation', true]])
  })
  it("the chamber's own workforce council is not the workforce board", () => {
    expect(read('Join the Education & Workforce Council.').workforce?.level).not.toBe('board')
  })
})
