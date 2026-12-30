import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Owner rule: a public page makes one registration ask. The 2026-11-05 crawl found these pages carrying a second one
// (a state-colored band, a bottom action band, a footer band, a repeated button). They must not get it back.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('one registration ask per page', () => {
  it('layoff state and company pages have no candidate band beside the box', () => {
    for (const p of ['src/app/layoffs/[state]/page.tsx', 'src/app/layoffs/company/[slug]/page.tsx']) expect(read(p)).not.toContain('<OrgCandidateBand')
  })
  it('pages with their own ask turn the footer band off', () => {
    for (const [p, page] of [['src/app/ai-skills/page.tsx', 'ai-skills'], ['src/app/funding/page.tsx', 'funding'], ['src/app/scam-watch/page.tsx', 'scam-watch'], ['src/app/layoffs/company/[slug]/page.tsx', 'layoffs']]) {
      expect(read(p), p).toContain(`<PublicSiteFooter page="${page}" cta={false} />`)
    }
  })
  it('seeker tool pages have no bottom action band; the box carries the tool-specific copy', () => {
    for (const t of ['job-loss-readiness', 'layoff-runway', 'layoff-deadlines', 'unemployment-estimator', 'ai-job-check', 'pay-check', 'salary-converter', 'resume-check', 'resume-job-match']) {
      expect(read(`src/app/tools/${t}/page.tsx`), t).not.toContain('<ActionBand')
    }
  })
  it('AI job check detail and compare pages leave the ask to the box', () => {
    for (const p of ['src/app/tools/ai-job-check/[slug]/page.tsx', 'src/app/tools/ai-job-check/compare/[pair]/page.tsx']) expect(read(p), p).not.toContain('MARKET_REALITY_START_HREF')
  })
  it('the home page asks for one thing, in the hero and again at the end, and its menu button is not orange', () => {
    expect(read('src/components/home/HomeHero.tsx').match(/MARKET_REALITY_START_HREF/g)?.length).toBe(2) // the import and the hero link
    expect(read('src/components/home/HomeClosing.tsx').match(/MARKET_REALITY_START_HREF/g)?.length).toBe(2)
    expect(read('src/components/home/HomeScoreSample.tsx')).not.toContain('MARKET_REALITY_START_HREF')
    const home = read('src/components/home/NewHome.tsx')
    expect(home).not.toContain('MARKET_REALITY_START_HREF')
    expect(read('src/components/marketing/refresh/parts.tsx')).toContain('<SiteNav quietCta />')
    expect(read('src/components/home/HomePillars.tsx')).not.toContain('MARKET_REALITY_START_HREF')
  })
  it('About asks for the score once, keeps the message form quiet, and states the mission and vision word for word', () => {
    const about = read('src/components/marketing/AboutPage.tsx').replace(/\s+/g, ' ')
    expect(about.match(/className=\{PILL\}/g)?.length).toBe(1)
    expect(read('src/components/marketing/SearchQuestionForm.tsx')).toMatch(/source="about"[\s\S]*?\n\s+quiet\n/)
    expect(about).not.toMatch(/TZP/) // owner, 2026-12-30: one line on the founder, no job history here
    expect(about).toContain('Our mission is to ensure every person knows the dignity of work.')
    expect(about).toContain('Jobs sustain people, communities and economies. But work is changing faster than anyone can keep up with alone. We envision a job market where communities come together, so every person has the support, resources and opportunities to take their next step.')
  })
  it('Coaching asks for the score once, calls Vic an AI coach, and offers no extras nobody can get yet', () => {
    const coaching = read('src/components/coaching/CoachingPageView.tsx')
    expect(coaching.match(/className=\{PILL\}/g)?.length).toBe(1)
    expect(coaching).toContain('Vic is an AI coach')
    expect(coaching).not.toMatch(/Checkr|Public Presence|coming soon/i)
    expect(read('src/components/dashboard/CoachChatCard.tsx')).toContain('Vic, your AI coach')
  })
  it('How it works asks once, at the top and the end, and quotes nobody (the people in our pictures are fictional)', () => {
    const how = read('src/components/marketing/HowItWorks.tsx')
    expect(how.match(/<Start placement=/g)?.length).toBe(2)
    expect(how).not.toMatch(/NewsletterSignup|PullTop|<video|Gmail(?! or Calendar step)|[Cc]ertified Executive/)
  })
})

describe('box above the tool', () => {
  const pages = (dir: string): string[] =>
    readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(`${dir}/${e.name}`) : e.name === 'page.tsx' ? [`${dir}/${e.name}`] : []))
  it('every tool page opens with the box, above the tool', () => {
    for (const p of pages('src/app/tools')) expect(read(p), p).toMatch(/<SeoPage\s+boxFirst/)
  })
  it('the WARN tools sit under Rapid response, so they show the organization box, not the job seeker one', () => {
    for (const t of ['warn-act-checker', 'warn-notice-generator']) expect(read(`src/app/tools/${t}/page.tsx`), t).toContain("{ name: 'Rapid response', path: '/rapid-response' }")
  })
})

describe('directory pages (workforce boards, job centers, economic development)', () => {
  it('open with the organization box; board and job center pages add the job seeker band (owner decisions 2026-11-16, 2026-11-17)', () => {
    const src = read('src/components/seo/OrgPageView.tsx')
    expect(src).toMatch(/look="audience"\s+boxFirst/)
    // Exactly one band, inside the board and job center branch, carrying the situation choice. Economic development keeps the
    // organization box alone.
    expect(src.match(/<OrgCandidateBand/g)?.length).toBe(1)
    expect(src).toMatch(/row\.kind === 'WORKFORCE_BOARD' \|\| row\.kind === 'JOB_CENTER' \? \([\s\S]*?<OrgCandidateBand[\s\S]*?situations=/)
    expect(src).not.toMatch(/row\.kind === 'ECON_DEV' \? \([\s\S]*?<OrgCandidateBand/)
    expect(src).toContain('Independent page. Not run by or affiliated with')
  })
})

describe('nonprofit directory pages', () => {
  it('open with the organization box, and the state page has no second claim band', () => {
    for (const p of ['src/app/nonprofits/[state]/page.tsx', 'src/app/nonprofits/[state]/[org]/page.tsx']) expect(read(p), p).toMatch(/<SeoPage\s+boxFirst/)
    expect(read('src/app/nonprofits/[state]/page.tsx')).not.toContain('<ActionBand')
    // A state theme (stateSlug) makes SeoPage show a job seeker band and hide the organization box: this page must not set one.
    expect(read('src/app/nonprofits/[state]/page.tsx')).not.toContain('stateSlug=')
  })
})

describe('state directory pages', () => {
  it('open with the organization box: no state theme (it swaps the box for a job seeker band) and no second claim band', () => {
    for (const r of ['workforce-boards', 'economic-development', 'job-centers', 'higher-education', 'nonprofits']) {
      const src = read(`src/app/${r}/[state]/page.tsx`)
      expect(src, r).toMatch(/<SeoPage[\s\S]*?boxFirst/)
      expect(src, r).not.toContain('stateSlug=')
      expect(src, r).not.toContain('<ActionBand')
      expect(src, r).toContain('Independent page. Not from or affiliated with')
    }
  })
})
