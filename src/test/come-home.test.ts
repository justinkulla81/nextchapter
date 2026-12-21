import { describe, expect, it } from 'vitest'
import {
  applyAlumniFacts, comeHomeLabel, comeHomeLines, comeHomeLinkFor, comeHomeLinkKey, comeHomePath, inviteAudience, inviteEmail, newsletterBlock, parseAlumniList,
  comeHomeRelocation, partnerOfAudience, reminderAudience, reminderDue, splitPlace, COLLEGE_PLAN,
} from '@/lib/alumni/come-home'
import { buildCampaignReport, buildGrantReport, originFrom, periodsFor, readCampaignLinks, OTHER } from '@/lib/workforce/edo-reports'
import { relocationIntentOf } from '@/lib/regions/relocation-intent'
import { ORG_NOTIFICATION_KINDS, KIND_LABELS, matchesFilter } from '@/lib/notifications/org-feed-kinds'

const NOW = new Date('2026-12-21T12:00:00Z')

describe('the Come home link', () => {
  it('is keyed by the college, unique among the organization’s links, and lands on the Come home page', () => {
    expect(comeHomeLinkKey('University of Louisville', new Set())).toBe('comehome-university-of-louisville')
    expect(comeHomeLinkKey('University of Louisville', new Set(['comehome-university-of-louisville']))).toBe('comehome-university-of-louisville-2')
    expect(comeHomeLinkKey('Jefferson Community and Technical College', new Set()).length).toBeLessThanOrEqual(40)
    expect(comeHomeLinkKey('Jefferson Community and Technical College', new Set())).toMatch(/^[a-z0-9-]{1,40}$/)
    expect(comeHomePath('demo-one-louisville-e8d04', 'comehome-x')).toBe('/i/demo-one-louisville-e8d04/come-home?c=comehome-x')
    expect(comeHomeLabel('Bellarmine University')).toBe('Come home: Bellarmine University')
  })
  it('keeps the college on the stored link, and finds a college’s link', () => {
    const links = readCampaignLinks({ campaignLinks: [{ key: 'comehome-uofl', label: 'Come home: UofL', target: '/i/x/come-home?c=comehome-uofl', partnerId: 'p1' }, { key: 'dallas', label: 'Dallas', partnerId: 'bad id!' }] })
    expect(links[0].partnerId).toBe('p1')
    expect(links[1].partnerId).toBeUndefined()
    expect(comeHomeLinkFor(links, 'p1')?.key).toBe('comehome-uofl')
    expect(comeHomeLinkFor(links, 'p2')).toBeNull()
  })
  it('names its college on the invitation campaign, and reads it back', () => {
    expect(partnerOfAudience(inviteAudience('cmx1'))).toBe('cmx1')
    expect(partnerOfAudience(reminderAudience('cmx1'))).toBe('cmx1')
    expect(partnerOfAudience('all')).toBeNull()
    expect(partnerOfAudience(null)).toBeNull()
  })
})

describe('what the college sends', () => {
  const a = { college: 'University of Louisville', region: 'Greater Louisville', org: 'One Louisville' }
  it('drafts a newsletter block with the link', () => {
    const t = newsletterBlock({ ...a, url: 'https://launchyournextchapter.com/i/x/c/comehome-uofl' })
    expect(t).toContain('Come home to Greater Louisville')
    expect(t).toContain('https://launchyournextchapter.com/i/x/c/comehome-uofl')
  })
  it('sends the invitation in the college’s name, with the personal link', () => {
    const e = inviteEmail(a, 'invite')
    expect(e.subject).toContain('University of Louisville')
    expect(e.body).toContain('{{link}}')
    expect(e.body.trim().endsWith('University of Louisville')).toBe(true)
    expect(inviteEmail(a, 'reminder').body).toContain('{{link}}')
  })
  it('reminds once, a week or more after the invitation', () => {
    const invited = new Date('2026-12-10T12:00:00Z')
    expect(reminderDue(invited, false, NOW)).toBe(true)
    expect(reminderDue(invited, true, NOW)).toBe(false)
    expect(reminderDue(new Date('2026-12-18T12:00:00Z'), false, NOW)).toBe(false)
    expect(reminderDue(null, false, NOW)).toBe(false)
  })
})

describe('the alumni list', () => {
  it('reads name, email, graduation year and city, with the state in the city or its own column', () => {
    const rows = parseAlumniList('name,email,grad year,city\nJordan Lee,Jordan.Lee@example.com,2014,"Chicago, IL"\nSam Ortiz,sam@example.com,Class of 2019,Nashville TN\nNo Place,np@example.com,2020,\ninfo,info@example.com,2010,"Austin, TX"\nJordan Again,jordan.lee@example.com,2014,"Denver, CO"')
    expect(rows[0]).toMatchObject({ name: 'Jordan Lee', firstName: 'Jordan', lastName: 'Lee', email: 'jordan.lee@example.com', gradYear: 2014, city: 'Chicago', state: 'IL', status: 'ok', title: 'Chicago, IL · Class of 2014' })
    expect(rows[1]).toMatchObject({ city: 'Nashville', state: 'TN', gradYear: 2019, status: 'ok' })
    expect(rows[2].status).toBe('no_place')
    expect(rows[3].status).toBe('role_mailbox')
    expect(rows[4].status).toBe('duplicate')
    const split = parseAlumniList('first name,last name,email,class year,city,state\nAva,Stone,ava@example.com,2011,Louisville,KY')
    expect(split[0]).toMatchObject({ name: 'Ava Stone', city: 'Louisville', state: 'KY', gradYear: 2011 })
  })
  it('splits a place', () => {
    expect(splitPlace('Chicago, IL', '')).toEqual({ city: 'Chicago', state: 'IL' })
    expect(splitPlace('TX', '')).toEqual({ city: null, state: 'TX' })
    expect(splitPlace('Atlanta', 'ga')).toEqual({ city: 'Atlanta', state: 'GA' })
  })
  it('keeps only alumni outside the region who may be emailed, and says why for the rest', () => {
    const rows = parseAlumniList('name,email,city\nA,a@example.com,"Chicago, IL"\nB,b@example.com,"Louisville, KY"\nC,c@example.com,"Smalltown, KY"\nD,d@example.com,"Dallas, TX"\nE,e@example.com,"Denver, CO"\nF,f@example.com,"Austin, TX"\nG,g@example.com,"Boston, MA"')
    const inRegion = (r: { city: string | null; state: string | null }) => (r.state === 'KY' ? (r.city === 'Louisville' ? true : null) : false)
    const out = applyAlumniFacts(rows, { inRegion, suppressed: new Set(['d@example.com']), risky: new Set(['e@example.com']), invited: new Set(['f@example.com']), joined: new Set(['g@example.com']) })
    expect(out.map((r) => r.status)).toEqual(['ok', 'in_region', 'place_unclear', 'suppressed', 'risky', 'already_invited', 'already_joined'])
  })
})

describe('what the college sees', () => {
  it('prints no count under 10', () => {
    const lines = comeHomeLines({ invited: 300, signedUp: 42, moved: 3, hired: 0 })
    expect(lines.map((l) => l.text)).toEqual(['42', 'Fewer than 10', '0'])
    expect(lines[1].value).toBeNull()
  })
  it('offers the college plan without a price', () => {
    expect(COLLEGE_PLAN.href).toBe('https://launchyournextchapter.com/higher-education')
    expect(JSON.stringify(COLLEGE_PLAN)).not.toMatch(/\$\d/)
  })
})

describe('the organization’s reports keep alumni campaigns on their own line', () => {
  const links = [
    { key: 'dallas-li', label: 'Dallas LinkedIn', market: '19100', target: null },
    { key: 'comehome-uofl', label: 'Come home: University of Louisville', market: null, target: null, partnerId: 'p1' },
  ]
  const { current, prior } = periodsFor('campaign', NOW)
  it('campaign report: the headline and the links leave alumni campaigns out; they have their own rows', () => {
    const r = buildCampaignReport(links, new Map([['dallas-li', { visits: 400, signups: 20 }], ['comehome-uofl', { visits: 90, signups: 12 }]]), new Map(), {}, current, (k) => k ?? 'Any market', '2026-12-21')
    expect(r.headline.value).toBe('20')
    expect(r.rows.map((x) => x.key)).toEqual(['dallas-li'])
    expect(r.alumni.rows.map((x) => x.key)).toEqual(['comehome-uofl'])
    expect(r.alumni.signups.text).toBe('12')
    expect(r.alumni.visits).toBe(90)
  })
  it('state grant report: an alumni line when there are alumni campaigns, under the privacy rule', () => {
    const g = buildGrantReport([], [], current, prior, undefined, null, null, 4)
    const line = g.lines.find((l) => l.key === 'alumni_campaigns')
    expect(line?.text).toBe('Fewer than 10')
    expect(buildGrantReport([], [], current, prior).lines.some((l) => l.key === 'alumni_campaigns')).toBe(false)
  })
})

describe('the feed', () => {
  it('has the first alumni sign-up and the first alum who moved home, under People', () => {
    for (const k of ['alumni_signup', 'alumni_moved'] as const) {
      expect(ORG_NOTIFICATION_KINDS).toContain(k)
      expect(KIND_LABELS[k]).toBe('Alumni')
      expect(matchesFilter({ kind: k, priority: 'normal' }, 'people')).toBe(true)
    }
  })
})

describe('a Come home arrival moving back', () => {
  it('counts as a returner in the region’s split on a yes, whether or not the college may count them', () => {
    const yes = relocationIntentOf({ relocationIntent: comeHomeRelocation('louisville-ky', 'yes', NOW.toISOString()) })
    expect(yes?.livedBefore).toBe('yes')
    // Not counted by the college (no comeHome tag): still a returner in the region's anonymous split.
    expect(originFrom({ market: OTHER, comeHome: false, intent: yes?.intent, livedBefore: yes?.livedBefore })).toBe('returner')
    const maybe = comeHomeRelocation('louisville-ky', 'maybe', NOW.toISOString())
    expect(maybe.livedBefore).toBeNull()
    expect(originFrom({ market: OTHER, comeHome: false, intent: maybe.intent, livedBefore: maybe.livedBefore })).toBe('mover')
    expect(comeHomeRelocation('louisville-ky', 'no', NOW.toISOString()).livedBefore).toBeNull()
  })
})
