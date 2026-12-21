import { describe, expect, it } from 'vitest'
import {
  EMPTY_PROMPT_STATE, MAX_UNOPENED_EMAILS, SAMPLE_MATCH, SAMPLE_SUGGESTED, emailedOnce, mayPrompt, notInterested, openToRegion, optedIn, payLine, pickPrompt,
  promptCopy, promptStateOf, qualifies, snoozed, suggestedLines, suggestedRelocationOn, weekIndex, type RegionMatch,
} from '@/lib/regions/relocation-prompt'
import { readSearchExpansion } from '@/lib/profile/search-expansion'
import { buildCampaignReport, buildGrantReport, csvRows, monthPeriod, suggestedSection } from '@/lib/workforce/edo-reports'
import { pickHomeNote } from '@/lib/redesign/home-note'

const LOU = { slug: 'louisville-ky', states: ['KY', 'IN'] }
const none = readSearchExpansion({})
const NOW = new Date('2026-12-21T12:00:00Z')
const match = (o: Partial<RegionMatch>): RegionMatch => ({ ...SAMPLE_MATCH, ...o })

describe('who can drive live prompts', () => {
  it('needs a paid, non-demo organization with the flag on', () => {
    expect(suggestedRelocationOn({ isDemo: false, plan: 'PAID', enabledFeatures: { suggestedRelocation: true } })).toBe(true)
    expect(suggestedRelocationOn({ isDemo: true, plan: 'PAID', enabledFeatures: { suggestedRelocation: true } })).toBe(false)
    expect(suggestedRelocationOn({ isDemo: false, plan: 'FREE', enabledFeatures: { suggestedRelocation: true } })).toBe(false)
    expect(suggestedRelocationOn({ isDemo: false, plan: 'PAID', enabledFeatures: {} })).toBe(false)
    expect(suggestedRelocationOn({ isDemo: false, plan: 'PAID', enabledFeatures: { suggestedRelocation: 'yes' } })).toBe(false)
  })
})

describe('who sees a prompt', () => {
  it('only members who said they would move, or search the region already', () => {
    expect(openToRegion({ relocation: { scope: 'ANYWHERE' }, expansion: none, livesInRegion: false }, LOU)).toBe(true)
    expect(openToRegion({ relocation: { scope: 'LOCAL' }, expansion: none, livesInRegion: false }, LOU)).toBe(false)
    expect(openToRegion({ relocation: { scope: 'RADIUS', radiusMiles: 100 }, expansion: none, livesInRegion: false }, LOU)).toBe(false)
    expect(openToRegion({ relocation: { scope: 'STATES', states: ['TX'] }, expansion: none, livesInRegion: false }, LOU)).toBe(false)
    expect(openToRegion({ relocation: { scope: 'STATES', states: ['IN', 'TX'] }, expansion: none, livesInRegion: false }, LOU)).toBe(true)
    expect(openToRegion({ relocation: { scope: 'LOCAL' }, expansion: readSearchExpansion({ states: ['KY'] }), livesInRegion: false }, LOU)).toBe(true)
  })
  it('never someone who already lives there', () => {
    expect(openToRegion({ relocation: { scope: 'ANYWHERE' }, expansion: none, livesInRegion: true }, LOU)).toBe(false)
  })
})

describe('the member’s record', () => {
  it('reads back what it wrote and drops bad values', () => {
    const s = optedIn(notInterested(snoozed(EMPTY_PROMPT_STATE, 'x', NOW), 'y'), 'louisville-ky', 'org1', NOW)
    expect(promptStateOf({ relocationPrompts: JSON.parse(JSON.stringify(s)) })).toEqual(s)
    expect(promptStateOf({ relocationPrompts: { notInterested: [1, 'a'], emailed: { a: -1, b: 2 } } })).toMatchObject({ notInterested: ['a'], emailed: { b: 2 } })
    expect(promptStateOf(null)).toEqual(EMPTY_PROMPT_STATE)
  })
  it('Not now waits a week; Not interested is for good; asking for help stops it', () => {
    const later = new Date(NOW.getTime() + 8 * 86_400_000)
    const s = snoozed(EMPTY_PROMPT_STATE, 'louisville-ky', NOW)
    expect(mayPrompt(s, 'louisville-ky', 'home', NOW)).toBe(false)
    expect(mayPrompt(s, 'louisville-ky', 'home', later)).toBe(true)
    expect(mayPrompt(notInterested(EMPTY_PROMPT_STATE, 'louisville-ky'), 'louisville-ky', 'home', later)).toBe(false)
    expect(mayPrompt(notInterested(EMPTY_PROMPT_STATE, 'louisville-ky'), 'columbus-oh', 'home', later)).toBe(true)
    expect(mayPrompt(optedIn(EMPTY_PROMPT_STATE, 'louisville-ky', 'o', NOW), 'louisville-ky', 'email', later)).toBe(false)
  })
  it('one email a week, and none after four unopened', () => {
    let s = emailedOnce(EMPTY_PROMPT_STATE, 'louisville-ky', NOW)
    expect(mayPrompt(s, 'louisville-ky', 'email', NOW)).toBe(false)
    expect(mayPrompt(s, 'louisville-ky', 'home', NOW)).toBe(true)
    for (let i = 1; i < MAX_UNOPENED_EMAILS; i++) s = emailedOnce(s, 'louisville-ky', new Date(NOW.getTime() + i * 7 * 86_400_000))
    const next = new Date(NOW.getTime() + MAX_UNOPENED_EMAILS * 7 * 86_400_000)
    expect(mayPrompt(s, 'louisville-ky', 'email', next)).toBe(false)
    // Opening it starts the count again.
    expect(mayPrompt(snoozed(s, 'louisville-ky', NOW), 'louisville-ky', 'email', next)).toBe(true)
  })
})

describe('matching and picking', () => {
  it('needs enough jobs and pay that goes at least as far', () => {
    expect(qualifies(match({ jobs: 4 }))).toBe(false)
    expect(qualifies(match({ jobs: 5, priceDiff: 3 }))).toBe(false)
    expect(qualifies(match({ jobs: 5, priceDiff: 0 }))).toBe(true)
  })
  it('one region at a time; close matches take turns week by week; a weak one never pushes out a strong one', () => {
    const a = match({ region: 'a', jobs: 40 })
    const b = match({ region: 'b', jobs: 30 })
    const weak = match({ region: 'weak', jobs: 6 })
    const seen = new Set<string>()
    for (let w = 0; w < 6; w++) seen.add(pickPrompt([weak, a, b], 'member-1', new Date(NOW.getTime() + w * 7 * 86_400_000))!.region)
    expect([...seen].sort()).toEqual(['a', 'b'])
    expect(pickPrompt([match({ jobs: 2 })], 'm', NOW)).toBeNull()
  })
  it('members start the rotation at different places, so no partner is always first', () => {
    const a = match({ region: 'a', jobs: 40 })
    const b = match({ region: 'b', jobs: 40 })
    const firsts = new Set(['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((m) => pickPrompt([a, b], m, NOW)!.region))
    expect(firsts.size).toBe(2)
  })
  it('weeks start on Monday', () => {
    expect(weekIndex(new Date('2026-12-21T00:00:00Z'))).toBe(weekIndex(new Date('2026-12-27T23:59:00Z')))
    expect(weekIndex(new Date('2026-12-28T00:00:00Z'))).toBe(weekIndex(new Date('2026-12-21T00:00:00Z')) + 1)
  })
})

describe('words', () => {
  it('names the dollar figure when there is one, else the price difference', () => {
    expect(payLine(SAMPLE_MATCH)).toBe('A typical $92,000 there is worth about $102,000 where you live now, in Chicago.')
    expect(payLine(match({ medianPay: null, payAtHome: null }))).toBe('Everyday prices there run about 10% lower than in Chicago, so the same pay goes further.')
    const c = promptCopy(SAMPLE_MATCH, 'email')
    expect(c.title).toBe('Louisville is hiring in finance: 42 open jobs that fit you')
    expect(c.startHref).toBe('/dashboard/relocate/louisville-ky?s=email')
    expect(c.notInterestedLabel).toBe('Not interested in Louisville')
  })
})

describe('what the organization sees', () => {
  it('counts under 10 are withheld', () => {
    const lines = suggestedLines({ prompted: 120, clicked: 9, optedIn: 0, moved: 3 })
    expect(lines.map((l) => l.text)).toEqual(['120', 'Fewer than 10', '0', 'Fewer than 10'])
  })
  it('its own line in the state grant report, its own section in the campaign report, never in the campaign headline', () => {
    const { current, prior } = { current: monthPeriod(NOW), prior: monthPeriod(NOW, 1) }
    const g = buildGrantReport([], [], current, prior, undefined, null, null, null, { counts: SAMPLE_SUGGESTED, sample: true })
    const line = g.lines.find((l) => l.key === 'suggested_on_nextchapter')
    expect(line?.text).toBe('41')
    expect(line?.note).toMatch(/^Sample figures\./)
    expect(buildGrantReport([], [], current, prior).lines.some((l) => l.key === 'suggested_on_nextchapter')).toBe(false)
    const c = { ...buildCampaignReport([], new Map(), new Map(), {}, current, () => 'Any market', '2026-12-01'), suggested: suggestedSection({ counts: SAMPLE_SUGGESTED, sample: false }) }
    expect(c.headline.value).toBe('0')
    expect(csvRows(c, 'campaign').filter((r) => r.kind === 'Suggested on NextChapter')).toHaveLength(4)
  })
})

describe('the Home note slot', () => {
  const base = { needsCoachingForm: false, searchStrategyIncomplete: false, reportReady: false, accountsNotConnected: false, stalledSearch: false, passiveToActive: false, firstWeek: null, gotHired: true, searchPlaybook: true }
  it('takes the place of the got-hired prompt, the playbook and the survey, and nothing above them', () => {
    expect(pickHomeNote({ ...base, relocationPrompt: true })).toBe('relocation_prompt')
    expect(pickHomeNote({ ...base, relocationPrompt: false })).toBe('got_hired')
    expect(pickHomeNote({ ...base, relocationPrompt: true, nextStep: true })).toBe('next_step')
    expect(pickHomeNote({ ...base, relocationPrompt: true, stalledSearch: true })).toBe('stalled_search')
  })
})
