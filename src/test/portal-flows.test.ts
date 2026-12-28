import { describe, expect, it } from 'vitest'
import { campaignWeekLines, groupCampaignWeek } from '@/lib/workforce/campaign-week'
import { employerSkillsSummary, employerSummaryText, introHow } from '@/lib/workforce/employer-skills-summary'
import { rapidResponseDraft } from '@/lib/workforce/layoff-outreach-core'
import type { Person } from '@/lib/workforce/skills-intel'

describe('campaign links in the Monday email', () => {
  const links = [{ key: 'dallas', label: 'Dallas LinkedIn ad' }, { key: 'chi', label: 'Chicago event' }]
  it('lists last week’s visits and sign-ups, busiest first, with small sign-up counts hidden', () => {
    const g = groupCampaignWeek([
      { org: 'o1', link: 'dallas', event: 'campaign_link_visited', n: BigInt(120) },
      { org: 'o1', link: 'dallas', event: 'he_member_joined', n: BigInt(3) },
      { org: 'o1', link: 'chi', event: 'campaign_link_visited', n: BigInt(200) },
      { org: 'o2', link: 'x', event: 'campaign_link_visited', n: BigInt(5) },
    ])
    const r = campaignWeekLines(links, g.get('o1'), 'https://example.com/r')!
    expect(r.visits).toBe(320)
    expect(r.lines[2]).toBe('• Chicago event: 200 visits, no sign-ups')
    expect(r.lines[3]).toBe('• Dallas LinkedIn ad: 120 visits, Fewer than 10 sign-ups')
  })
  it('says nothing when there was no activity', () => {
    expect(campaignWeekLines(links, undefined, 'u')).toBeNull()
    expect(campaignWeekLines(links, groupCampaignWeek([{ org: 'o1', link: 'gone', event: 'campaign_link_visited', n: 4 }]).get('o1'), 'u')).toBeNull()
  })
})

describe('skills summary for an employer', () => {
  const p = (o: Partial<Person>): Person => ({ function: 'Finance', industry: null, level: null, years: null, weeksOut: null, keywords: ['financial modeling', 'SQL'], dossier: false, ...o })
  it('counts skills without names and shows groups under 10 as <10 (it goes outside staff)', () => {
    const people = [...Array(12)].map(() => p({})).concat([p({ relocating: true }), p({ relocating: true, keywords: ['Salesforce'] }), p({ landed: true })])
    const s = employerSkillsSummary(people)
    expect(s.people.text).toBe('14')
    expect(s.relocating.text).toBe('<10')
    const sql = s.skills.find((k) => k.skill === 'SQL')
    expect(sql?.people.text).toBe('13')
    expect(s.skills.find((k) => k.skill === 'Salesforce')?.people.text ?? '<10').toBe('<10')
    const text = employerSummaryText({ org: 'One Louisville', employer: 'Humana', summary: s, url: 'https://x/view/t', introHow: introHow('One Louisville', null) })
    expect(text).toContain('<10 of them moving here')
    expect(text).toContain('under 10 reads')
    expect(text).toContain('when they say yes')
  })
})

describe('reach out to the employer', () => {
  it('offers accounts, hiring member introductions and the board’s training money together', () => {
    const d = rapidResponseDraft({ org: 'One Louisville', employer: 'Acme', contactName: 'Pat Lee', contactEmail: 'pat@example.com', workers: 300, signUpUrl: 'https://launchyournextchapter.com/i/x/rapid/1', sender: null, hiringMembers: 14, boardName: 'KentuckianaWorks' })
    expect(d.body).toContain('free NextChapter accounts')
    expect(d.body).toContain('14 member employers')
    expect(d.body).toContain('KentuckianaWorks')
    expect(d.body).toContain('/rapid/1')
  })
})
