import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl, sharedLoad } from '@/lib/db/heavy'

// Chris, the featured participant of a workforce demo (src/lib/workforce/demo.ts, featured = 115): an IT support manager laid
// off from Keystone Mutual Insurance (sample insurer) in its newest, 120-seat layoff, weighing a modest move into customer
// success. Owner, 2026-12-07: the participant view should show Chris's own search, page by page (strategy after the résumé,
// his week, jobs ranked for him, the search agent, his network, every community's benefits, his coach, WIOA training funds),
// and the coach's view of the same search. Everything about Chris and the people around him is sample text; the jobs are real
// Louisville postings (chrisJobs below). Dates are relative to the day the page is read, so the story never goes stale.

const DAY = 86_400_000
export const LAID_OFF_DAYS_AGO = 6
export const dayLabel = (daysFromNow: number, now = new Date()) =>
  new Date(now.getTime() + daysFromNow * DAY).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' })

export const CHRIS = {
  title: 'IT Support Manager',
  employer: 'Keystone Mutual Insurance',
  years: 10,
  team: 8,
  target: 'Customer Success',
  school: 'University of Louisville',
  coach: 'Grace Lindqvist',
  skills: ['IT service management', 'Help desk', 'People management', 'ServiceNow', 'Vendor management', 'ITIL', 'Microsoft 365'],
  wins: ['Cut the ticket backlog 40% in a year', 'Led a team of 8 across two shifts', 'Rolled ServiceNow out to 1,400 employees', 'Kept a 96% user satisfaction score'],
  // From the skills bridge on Learn (customer success postings that list skills).
  gaps: [
    { skill: 'Onboarding', share: 43 },
    { skill: 'Excel', share: 19 },
    { skill: 'CRM', share: 19 },
    { skill: 'Project management', share: 18 },
    { skill: 'Salesforce', share: 16 },
  ],
}

export const STRATEGY = {
  grade: 'B',
  gradeWhy: 'Ten years and a clear record running support. What holds the grade back: an IT title, no customer-facing numbers, and no CRM on the résumé.',
  read: [
    { tone: 'good' as const, text: 'Ten years leading a service desk, with numbers: backlog down 40%, satisfaction at 96%.' },
    { tone: 'good' as const, text: 'People management (a team of 8) is asked for in 11% of Louisville postings and few people show it.' },
    { tone: 'warm' as const, text: 'The headline says “IT Support Manager”. Customer success hiring managers will not see themselves in it.' },
    { tone: 'warm' as const, text: 'No CRM or onboarding work shows, and those lead the customer success postings.' },
  ],
  lanes: [
    {
      name: 'Lane 1: IT service and support manager',
      effort: 60,
      why: 'The fastest way back: same level, same work, and Louisville insurers, hospitals and logistics firms are hiring for it.',
      moves: ['Apply to 6 roles a week at manager level', 'Lead with the ServiceNow rollout and the backlog number'],
    },
    {
      name: 'Lane 2: customer success or implementation manager',
      effort: 40,
      why: 'A modest pivot: running support for 1,400 users is customer success inside a company. Two skills close most of the gap.',
      moves: ['Apply to 4 roles a week at software and insurtech firms', 'Start Salesforce basics; add an onboarding story to the résumé'],
    },
  ],
  thisWeek: [
    'Rewrite the headline: “Support leader who keeps 1,400 people working”',
    'Add three numbers to the Keystone role',
    'Send 10 applications: 6 in lane 1, 4 in lane 2',
    'Ask two UofL alumni in customer success for 20 minutes',
    'Finish module 1 of Salesforce basics',
  ],
}

export const WEEK = {
  week: 1,
  mood: 'Getting there',
  points: 115,
  goal: 150,
  streak: 5,
  sprint: [
    { what: 'Upload your résumé and read your Market Reality Assessment', pts: 20, done: true },
    { what: 'File for unemployment insurance', pts: 10, done: true },
    { what: 'Rewrite your headline for both lanes', pts: 15, done: true },
    { what: 'Apply to 6 IT service manager roles', pts: 30, done: true },
    { what: 'Send 5 personalized outreach messages', pts: 15, done: true },
    { what: 'Have a coffee chat with a UofL alum in customer success', pts: 30, done: false },
    { what: 'Apply to 4 customer success roles', pts: 20, done: false },
    { what: 'Complete module 1 of Salesforce basics', pts: 10, done: false },
  ],
  effort: [
    { label: 'Applications', n: 6 },
    { label: 'Outreach messages', n: 9 },
    { label: 'Conversations', n: 2 },
    { label: 'Replies', n: 2 },
  ],
}

export const AGENT = [
  {
    kind: 'Refine',
    title: 'Two of your applications aimed a level too high',
    detail: 'The IT director roles you applied to ask for 12+ years and budget ownership. Manager roles reply about three times as often for people with your record.',
    action: 'Show me manager roles instead',
  },
  {
    kind: 'Pivot',
    title: 'Customer success fits 7 of your 10 strongest skills',
    detail: 'Support leadership, escalations and people management carry over. Software and insurtech companies near Louisville are hiring for it now.',
    action: 'See the customer success lane',
  },
  {
    kind: 'Learn',
    title: 'Salesforce shows up in 16% of customer success postings',
    detail: 'A 12-hour Salesforce basics course is free through One Louisville, and the certificate version can be paid for with WIOA training funds.',
    action: 'Add it to my plan',
  },
  {
    kind: 'Fractional',
    title: 'Contract IT service desk lead, 3 to 6 months',
    detail: 'Two local contract roles fit you today. They bring in money while you search and keep your record current.',
    action: 'See contract roles',
  },
  {
    kind: 'Outreach',
    title: 'Three messages are drafted for you to review',
    detail: 'To UofL alumni at two companies on your list, and a former Keystone colleague now at a hiring insurer. You edit and send them yourself.',
    action: 'Review the drafts',
  },
]

export const NETWORK = {
  stats: [
    { label: 'Contacts organized', n: 214 },
    { label: 'Warm paths to target companies', n: 11 },
    { label: 'Follow-ups due this week', n: 3 },
  ],
  intros: [
    { who: 'Rowan Sterling', how: 'UofL ’12 · Customer Success Lead at Lanterra Software', path: 'UofL alumni network', ask: 'Ask for 20 minutes on moving from IT into customer success' },
    { who: 'Dana Whitcombe', how: 'Former Keystone colleague · Service Delivery Manager at Copperleaf Financial', path: 'Your past employer', ask: 'Ask about the open service desk manager role' },
    { who: 'Priya Holloway', how: 'Talent lead at Summit Ridge Health Partners', path: 'One Louisville member company', ask: 'Ask to be considered for IT operations roles' },
  ],
  followUps: [
    { who: 'Marcus Lee', what: 'Thank him for Tuesday’s call and send the résumé he asked for', due: 1 },
    { who: 'Riverbend Logistics recruiter', what: 'Check on your application from last week', due: 2 },
    { who: 'Jen Ortiz', what: 'Reply to her intro to the Brightline support director', due: 3 },
  ],
  events: [
    { what: 'One Louisville networking night for people in transition', when: 3, who: 'One Louisville' },
    { what: 'UofL alumni career mixer, customer and client roles', when: 8, who: 'University of Louisville' },
    { what: 'Keystone Mutual alumni group check-in (25 members)', when: 5, who: 'Your past employer' },
  ],
}

// Every community Chris belongs to and what each one gives him. The workforce board and the university entries describe
// what such an organization could add; the demo says so on the page.
export const COMMUNITIES = [
  {
    name: 'Keystone Mutual Insurance',
    kind: 'Your past employer',
    items: [
      { what: 'Severance', detail: '12 weeks of pay, starting with your final paycheck' },
      { what: 'Health coverage', detail: 'COBRA premiums paid for 3 months' },
      { what: 'Career support seat', detail: 'Your NextChapter account and coaching, through the layoff response' },
      { what: 'A reference letter', detail: 'From your director, on request' },
    ],
  },
  {
    name: 'One Louisville Talent Hub',
    kind: 'Your workforce program',
    items: [
      { what: 'Coaching', detail: 'One-to-one with Grace Lindqvist' },
      { what: 'Benefits session', detail: 'Unemployment, health coverage and training funds in one hour' },
      { what: 'AI at Work course', detail: 'Four weeks, online, free' },
      { what: 'Introductions', detail: 'To 8 member companies that are hiring' },
    ],
  },
  {
    name: 'KentuckianaWorks',
    kind: 'Your workforce board',
    items: [
      { what: 'WIOA training funds', detail: 'Can pay for an approved certificate, like Salesforce administrator' },
      { what: 'Kentucky Career Center', detail: 'Workshops and in-person help in Louisville' },
      { what: 'Dislocated worker services', detail: 'For people laid off, whatever the company size' },
    ],
  },
  {
    name: 'University of Louisville',
    kind: 'Your university',
    items: [
      { what: 'Career help for alumni', detail: 'Business and engineering career centers help alumni at any stage; the University Career Center for two years after graduation' },
      { what: 'Alumni who take your call', detail: '4 alumni in customer success at companies on your list' },
      { what: 'Continuing education', detail: 'Short courses in project management and data' },
    ],
  },
  {
    name: 'Commonwealth of Kentucky',
    kind: 'Your state',
    items: [
      { what: 'Unemployment insurance', detail: 'Weekly payments while you search; filed in week 1' },
      { what: 'Health coverage options', detail: 'Plans and help after COBRA ends' },
    ],
  },
]

export const COACH = {
  name: 'Grace Lindqvist',
  focus: 'Financial services and technology',
  lastSession: -3,
  nextSession: 3,
  followUps: [
    { who: 'Chris', what: 'Rewrite the headline for both lanes', done: true },
    { who: 'Chris', what: 'Book a call with one UofL alum in customer success', done: false },
    { who: 'Grace', what: 'Introduce Chris to the Summit Ridge talent lead', done: true },
    { who: 'Grace', what: 'Check whether WIOA can pay for the Salesforce certificate', done: false },
  ],
  prep: [
    'Two replies from 6 IT applications: on pace. Zero from the 2 director roles: retarget.',
    'Customer success lane not started yet. Ask what is holding him back.',
    'Mood went from “Stuck” to “Getting there” this week.',
    'Severance runs 12 weeks: there is time for a 6-week certificate if he wants it.',
  ],
}

export const COACH_CLIENTS = [
  { name: 'Chris', situation: 'Laid off, Keystone Mutual · week 1', shared: true, signal: 'On pace · next session in 3 days' },
  { name: 'Avery Northcott', situation: 'Laid off, Brightline · week 6', shared: true, signal: 'No applications in 10 days' },
  { name: 'Jordan Pemberton', situation: 'Moving to Louisville', shared: true, signal: 'Two interviews this week' },
  { name: 'Harper Galloway', situation: 'In WIOA training', shared: false, signal: 'Not shared' },
]

// WIOA intake, as the job seeker fills it in and as the board receives it. A proposal built for the demo (owner, 2026-12-07,
// after KentuckianaWorks asked on the Dec 7 call): the platform collects what a career coach needs before the first meeting;
// eligibility, enrollment and case notes stay in the state's system. Nothing here stores a Social Security number.
export const WIOA_QUESTIONS = [
  { q: 'Were you laid off, or told you will be?', a: 'Yes, laid off', from: 'Your profile' },
  { q: 'Employer and last day', a: 'Keystone Mutual Insurance', from: 'Your profile', days: -LAID_OFF_DAYS_AGO },
  { q: 'Is the job coming back?', a: 'No, the role was eliminated', from: 'You answered' },
  { q: 'Did you file for unemployment insurance?', a: 'Yes', from: 'Your weekly plan' },
  { q: 'Do you live in Kentucky?', a: 'Yes, Jefferson County', from: 'Your profile' },
  { q: 'Are you a veteran or a veteran’s spouse?', a: 'No', from: 'You answered' },
  { q: 'Training you are interested in', a: 'Salesforce administrator certificate', from: 'Your learning plan' },
]
export const WIOA_DOCS = [
  { doc: 'Layoff letter or notice from Keystone Mutual', ready: true, how: 'Uploaded; sent to the board only' },
  { doc: 'Unemployment insurance claim confirmation', ready: true, how: 'Uploaded; sent to the board only' },
  { doc: 'Résumé', ready: true, how: 'From your NextChapter profile' },
  { doc: 'Photo ID', ready: false, how: 'Bring it to your appointment' },
  { doc: 'Proof of the right to work in the U.S.', ready: false, how: 'Bring it to your appointment. We never ask for your Social Security number.' },
]
export const WIOA_QUEUE = [
  { name: 'Chris', from: 'One Louisville', layoff: 'Keystone Mutual Insurance', days: 0, category: 'Dislocated worker (likely)', docs: '3 of 5', training: 'Salesforce administrator', status: 'New' },
  { name: 'Jamie Castellano', from: 'Layoff sign-up page', layoff: 'Brightline Customer Solutions', days: 1, category: 'Dislocated worker (likely)', docs: '4 of 5', training: 'Data analytics certificate', status: 'Appointment set' },
  { name: 'Emerson Kincaid', from: 'Kentucky Career Center', layoff: 'Brightline Customer Solutions', days: 2, category: 'Dislocated worker (likely)', docs: '5 of 5', training: 'AI at Work', status: 'Sent to the state system' },
  { name: 'Reese Drummond', from: 'University of Louisville', layoff: 'Not a layoff', days: 3, category: 'Adult (check)', docs: '2 of 5', training: 'Project management (CAPM)', status: 'New' },
  { name: 'Blair Oakridge', from: 'Riverbend Logistics', layoff: 'Riverbend Logistics Co.', days: 5, category: 'Dislocated worker (likely)', docs: '5 of 5', training: 'Supply chain certificate', status: 'Enrolled' },
]

export type ChrisJob = { id: string; title: string; company: string; level: string | null; min: number | null; max: number | null; lane: 1 | 2; fit: string; gap: string | null }

// The database filter is a loose substring match ("it manager" also matches "Credit Manager"); the regexes below decide.
const LANE1 = ['it support', 'it service', 'service desk', 'help desk', 'helpdesk', 'desktop support', 'it operations', 'it manager', 'technical support']
const LANE2 = ['customer success', 'client success', 'implementation', 'customer onboarding', 'client services manager', 'customer experience manager']
const LANE1_RE = /\b(it|i\.t\.)\s+(support|service|services|operations|manager|director|lead|supervisor)\b|\bservice desk\b|\bhelp ?desk\b|\bdesktop support\b|\btechnical support (manager|lead|supervisor)\b/i
const LANE2_RE = /\bcustomer success\b|\bclient success\b|\bimplementation (manager|lead|consultant|specialist)\b|\bcustomer onboarding\b|\bclient services manager\b|\bcustomer experience manager\b/i
const HIGH = new Set(['C_SUITE', 'EVP_SVP', 'VP'])

// Real postings near the demo's city that fit Chris's two lanes: one bounded read (at most 80 narrow rows, no descriptions)
// per city, shared across instances for six hours. About 80 × 250 B = 20 KB a load, four loads a day per city.
export const chrisJobs = memoTtl(
  6 * 3_600_000,
  (city: string, state: string) => `${city}|${state}`,
  (city: string, state: string) => sharedLoad(`demo-chris-jobs:v2:${city.toLowerCase()}|${state.toLowerCase()}`, 6 * 3600, () => loadChrisJobs(city, state)),
)

async function loadChrisJobs(city: string, state: string): Promise<ChrisJob[]> {
  const now = new Date()
  const rows = await prisma.exclusiveJobPosting.findMany({
    where: {
      status: 'approved',
      archivedAt: null,
      location: { contains: city, mode: 'insensitive' },
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { OR: [{ location: { contains: `, ${state}` } }, { location: { contains: state, mode: 'insensitive' } }] },
        { OR: [...LANE1, ...LANE2].map((k) => ({ title: { contains: k, mode: 'insensitive' as const } })) },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 80,
    select: { id: true, title: true, companyName: true, level: true, salaryMin: true, salaryMax: true },
  })
  const seen = new Set<string>()
  const out: ChrisJob[] = []
  for (const r of rows) {
    const key = `${r.title.toLowerCase()}|${r.companyName.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    const t = r.title.toLowerCase()
    const lane: 1 | 2 | 0 = LANE1_RE.test(r.title) ? 1 : LANE2_RE.test(r.title) ? 2 : 0
    if (!lane) continue
    const high = (r.level && HIGH.has(r.level)) || /\b(director|vp|vice president|head of)\b/.test(t)
    const fit = high
      ? 'Stretch: asks for a level above yours'
      : lane === 1
        ? 'Strong fit: your level and ten years running a service desk'
        : 'Good fit: support leadership and escalations carry over'
    const gap = lane === 1 ? (/\b(azure|aws|cloud)\b/.test(t) ? 'Cloud certification' : null) : 'CRM / Salesforce'
    out.push({ id: r.id, title: r.title, company: r.companyName, level: r.level, min: r.salaryMin, max: r.salaryMax, lane, fit, gap })
  }
  // Strong fits first, then good fits, stretches last; at most 10.
  const rank = (j: ChrisJob) => (j.fit.startsWith('Strong') ? 0 : j.fit.startsWith('Good') ? 1 : 2)
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, 10)
}
