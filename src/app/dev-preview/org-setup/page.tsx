'use client'

// Preview of the program builder (Admin › Overview) and the invited person's short setup, with sample data and no database.
// Open http://localhost:3000/dev-preview/org-setup?step=markets (org, people, region, markets, industries, campaign, rules, partners),
// ?view=home for the program's home, or ?invite=staff (rapid_response, partner, employer) for an invite's setup.

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { SetupSequence } from '@/components/higher-ed/SetupSequence'
import { InviteSetup } from '@/components/higher-ed/InviteSetup'
import { isSetupStepKey, setupSteps } from '@/lib/workforce/setup-sequence'
import { EMPTY_STATE, buildSetupTodos, demoProgram, type ProgramState } from '@/lib/workforce/program-builder'
import { EMPTY_INVITE_STATE, inviteSteps, inviteTodos, isInviteKind, type InviteFacts } from '@/lib/workforce/invite-setup'
import type { BuilderData } from '@/lib/workforce/program-builder-data'
import type { InviteSetupData } from '@/lib/workforce/invite-setup-data'

const METROS: BuilderData['metros'] = [
  { cbsa: '19100', name: 'Dallas-Fort Worth-Arlington, TX', st: 'TX', openings: 41210, payMed: 98000, payAdj: 94000, laidOff12m: 6200, aiExposure: 0.41, colleges: 88, ccPer100k: 1.1, population: 8100000 },
  { cbsa: '34980', name: 'Nashville-Davidson--Murfreesboro--Franklin, TN', st: 'TN', openings: 15800, payMed: 91000, payAdj: 90000, laidOff12m: 1900, aiExposure: 0.38, colleges: 40, ccPer100k: 0.9, population: 2100000 },
  { cbsa: '16980', name: 'Chicago-Naperville-Elgin, IL-IN', st: 'IL', openings: 52100, payMed: 101000, payAdj: 92000, laidOff12m: 9800, aiExposure: 0.42, colleges: 140, ccPer100k: 1.0, population: 9300000 },
  { cbsa: '17140', name: 'Cincinnati, OH-KY-IN', st: 'OH', openings: 12900, payMed: 88000, payAdj: 89000, laidOff12m: 1500, aiExposure: 0.37, colleges: 45, ccPer100k: 1.2, population: 2250000 },
]

// Louisville's private-sector jobs by sector against the US (bundled QCEW 2025 annual figures, 12 counties).
const INDUSTRIES = {
  suggested: [
    { code: '48-49', label: 'Transportation & warehousing', reason: '2.1× the US share of jobs · 60,385 jobs' },
    { code: '31-33', label: 'Manufacturing', reason: '1.4× the US share of jobs · 81,212 jobs' },
    { code: '62', label: 'Health care', reason: '17% of the region’s private-sector jobs · 101,049 jobs' },
    { code: '52', label: 'Finance & insurance', reason: '1.2× the US share of jobs · 33,886 jobs' },
    { code: '44-45', label: 'Retail', reason: '11% of the region’s private-sector jobs · 65,523 jobs' },
    { code: '72', label: 'Hotels & food service', reason: '10% of the region’s private-sector jobs · 57,531 jobs' },
  ],
  others: [
    { code: '54', label: 'Professional & technical services', reason: '5.5% of the region’s private-sector jobs' },
    { code: '56', label: 'Admin & staffing', reason: '6.7% of the region’s private-sector jobs' },
    { code: '51', label: 'Information, media & telecom', reason: '1.2% of the region’s private-sector jobs' },
  ],
}

function sampleBuilder(started: boolean, step: string | null): BuilderData {
  const demo = demoProgram(new Date('2026-12-21T12:00:00Z'), { counties: ['21111', '18019'], markets: ['19100', '34980'] })
  const state: ProgramState = started ? demo.state : structuredClone(EMPTY_STATE)
  const steps = setupSteps({
    orgSaved: true, region: { label: 'Louisville, KY', radiusMiles: 40 }, trackedMarkets: started ? ['19100', '34980'] : [], trackedIndustries: started ? ['62', '52'] : [], campaigns: state.campaigns.length,
    rulesSaved: started, otherStaff: 0, staffRoles: true, staffDrafted: started ? 3 : 0, partnersInvited: 0, partnersJoined: 0, memberCompanies: 0, partnersDrafted: 0,
  })
  const markets = started ? demo.markets : []
  const todos = buildSetupTodos({
    steps, state, drafts: started ? demo.drafts : {}, markets, marketNames: { '19100': 'Dallas', '34980': 'Nashville' }, campaignLinks: {},
    orgName: 'One Louisville', homeCity: 'Louisville', publicUrl: 'https://workforce.launchyournextchapter.com/one-louisville', setupHref: '#', hasLogo: false, memberCompanies: 0,
  })
  return {
    orgId: 'preview', slug: 'one-louisville', base: '#', variant: 'full', demo: true, canEdit: false,
    org: { name: 'One Louisville', programName: 'Live in Lou', tagline: 'Economic development for Greater Louisville', logoUrl: null, accentColor: '#1d4ed8', orgType: 'ECONOMIC_DEVELOPMENT' },
    home: { cbsa: '31140', name: 'Louisville/Jefferson County, KY-IN', city: 'Louisville', state: 'KY' },
    counties: [
      { fips: '21111', name: 'Jefferson County', state: 'KY', jobs: 3612, entry: 640, colleges: 14, layoffs90d: 410 },
      { fips: '18019', name: 'Clark County', state: 'IN', jobs: 512, entry: 88, colleges: 2, layoffs90d: 35 },
      { fips: '21029', name: 'Bullitt County', state: 'KY', jobs: 230, entry: 40, colleges: 0, layoffs90d: 0 },
    ],
    employers: [
      { name: 'Example Health System', counties: ['Jefferson'], member: true, jobs: 412, status: 'in' },
      { name: 'Sample Logistics Co', counties: ['Jefferson'], member: false, jobs: 0, status: 'missing' },
      { name: 'Demo Bank', counties: ['Jefferson'], member: true, jobs: 0, status: 'none_open' },
    ],
    employersSource: 'Sample list',
    jobKinds: [{ code: '15', label: 'Software, data and IT', n: 410 }, { code: '29', label: 'Health care', n: 980 }, { code: '13', label: 'Business and finance', n: 620 }],
    industries: { ...INDUSTRIES, tracked: started ? ['62', '52'] : [], layoffMin: 100 },
    metros: METROS, suggestedMarkets: ['19100', '34980', '16980'], marketDetail: {}, incentives: [], grants: [], grantsCount: 12, regionLayoffs90d: 445,
    landingJobs: [{ title: 'Data analyst', company: 'Example Health System', city: 'Louisville' }, { title: 'Financial analyst', company: 'Demo Bank', city: 'Louisville' }],
    state, markets, campaigns: {}, campaignPages: { page: 'https://launchyournextchapter.com/demo/louisville-talent', markets: null },
    steps, initial: isSetupStepKey(step) ? step : 'people', skipped: [], drafts: started ? demo.drafts : {},
    modules: [{ key: 'hiring', figure: '4,354 jobs in your region' }, { key: 'layoffs', figure: '445 workers in layoff notices, 90 days' }],
    todos, dismissedTodos: [],
    events: started ? [{ key: 'layoff:n1:reach_out', source: 'layoff', title: 'Offer rapid response to Example Manufacturing', why: '220 workers in Jefferson County, filed Dec 10.', href: '#' }, { key: 'relocator:r1', source: 'relocator', title: 'Sample Person, data analyst moving from Dallas', why: 'Match them to open jobs.', href: '#' }] : [],
  }
}

const FACTS: InviteFacts = {
  mfaRequired: true, mfaVerified: true, regionNotices: 7, rapidStarted: 0, partnerNamed: false, partnerColleagues: 0, partnerCommitments: 0,
  companyProfile: false, companyJobs: 0, openToRelocators: false, pledgeAvailable: false, companyColleagues: 0,
}

function sampleInvite(kind: InviteSetupData['kind']): InviteSetupData {
  const steps = inviteSteps(kind, FACTS, EMPTY_INVITE_STATE)
  const hrefs = { home: '#', layoffs: '#', jobs: '#', partner: '#', employerPage: '#', mfa: '#', profile: '#' }
  return {
    kind, slug: 'one-louisville', orgId: 'preview', orgName: 'One Louisville', name: 'Sample Partner', demo: true, readOnly: false,
    steps, state: EMPTY_INVITE_STATE, finished: false, todos: inviteTodos(kind, steps, hrefs),
    role: kind === 'rapid_response'
      ? { label: 'Rapid response team', sees: 'Layoff notices in your region, rapid response pages, member companies and their jobs.', does: 'Opens layoff seats for a company’s people and approves the jobs employers post.' }
      : { label: 'Colleague (full)', sees: 'Every hub: people, member companies, jobs, the local market, reports and partners.', does: 'Adds jobs, opens layoff seats, invites partners. Admin settings stay with you.' },
    notices: [{ employer: 'Example Manufacturing', employees: 220, noticeDate: '2026-12-10T00:00:00.000Z' }, { employer: 'Sample Call Center', employees: 85, noticeDate: '2026-12-02T00:00:00.000Z' }],
    noticeCount: 7,
    counties: [{ fips: '21111', name: 'Jefferson County, KY' }, { fips: '18019', name: 'Clark County, IN' }, { fips: '21029', name: 'Bullitt County, KY' }],
    partner: { name: 'Sample County Partner', commitments: [] },
    commitmentChoices: [{ key: 'SEATS', label: 'Seats in programs or cohorts' }, { key: 'HIRING', label: 'Hiring local people first' }, { key: 'OPENINGS', label: 'Sharing open jobs' }],
    company: { id: 'c1', name: 'Example Health System', hasHiringLogin: true }, hrefs,
  }
}

function Preview() {
  const sp = useSearchParams()
  const invite = sp.get('invite')
  if (isInviteKind(invite)) {
    return (
      <main className="mx-auto max-w-4xl space-y-6 p-8">
        <InviteSetup data={sampleInvite(invite)} actions={null} />
      </main>
    )
  }
  const home = sp.get('view') === 'home'
  return (
    <main className="mx-auto max-w-6xl p-8">
      <SetupSequence
        data={sampleBuilder(home, sp.get('step'))}
        staffRoles
        requested={!home && !!sp.get('step')}
        hrefs={{ region: '#', plan: '#', mfa: '#', home: '#' }}
        mfa={{ required: false, selfVerified: false }}
        actions={null}
      />
    </main>
  )
}

export default function Page() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
