import { BOOKING_URL } from '@/lib/booking'
import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { HIGHER_ED_SHOTS } from './higher-education'
import type { OrgPageContent, PortalPageDef } from './types'
import { COLLEGE_INTEGRATIONS } from '@/lib/marketing/college-integrations'

// /for-colleges/<angle>: four landing pages for the higher education ad campaign (plan: 2026-11-02). Each ad sends its
// click to the page that matches its promise, and each page has its own analytics key, so a click, a booking and a
// claim are counted per angle. The pages share the organization page (src/components/marketing/refresh/OrgPage.tsx) and the higher education screens (Riverside College is
// invented). Every claim below is something the workspace does today:
//   - job news: an alum answers a check-in; with consent to share job news, development gets prospect signals for a
//     VP-and-above title and for a new employer (src/lib/higher-ed/transition.ts, raiseProspectSignals)
//   - an alum in an open transition is marked do-not-ask until it clears (transition.ts, doNotSolicit)
//   - the Resilience Fund and its printable donor report (src/lib/higher-ed/fund.ts, app/i/[slug]/report/fund)
//   - the giving-rate comparison appears only when both groups have 30 or more people (roi-math.ts)
//   - engagement scoring: activity counts only for alumni who share it; gifts always count (engagement.ts)
// Nothing here promises wealth screening, automatic job-change detection or an amount.

const { admin, alumni, caseload } = HIGHER_ED_SHOTS

const CALL = { label: 'Book a call with the founder', href: BOOKING_URL }
const CLAIM = { label: 'Claim your college’s page', href: '/higher-education#claim' }
const FREE_NOTE = 'The workspace is free for up to 50 people.'
const SHARED_FAQ = {
  claim: {
    q: 'Who can claim our page?',
    a: 'A staff member with a work email at your college’s domain. If we do not know your domain yet, our team follows up.',
  },
  counts: {
    q: 'What do we see about each alum?',
    a: 'Totals, with small groups held back so no one can be picked out. Job news reaches you from alumni who choose to share it, and from no one else.',
  },
  crm: {
    q: 'Does it connect to our CRM?',
    a: 'Yes, with the Institution plan. The systems we connect to are listed at https://launchyournextchapter.com/for-colleges/integrations.',
  },
}

function page(args: {
  slug: string
  key: string
  path: string
  headline: string
  lead: string
  note?: string
  picture: OrgPageContent['picture']
  pictureNote: string
  sides: OrgPageContent['sides']
  steps: OrgPageContent['steps']
  faq: OrgPageContent['faq']
  closingTitle: string
  jsonLd: { serviceName: string; serviceType: string; description: string; trailName: string }
}): PortalPageDef {
  const { path, picture } = args
  return {
    seo: { ...pageSeo(path), path, image: { src: picture.src, width: picture.width, height: picture.height, alt: picture.alt } },
    content: {
      analyticsKey: args.key,
      path,
      headline: args.headline,
      lead: args.lead,
      primary: CALL,
      secondary: CLAIM,
      note: args.note ?? FREE_NOTE,
      loginHref: PORTALS.higher_education.loginHref,
      picture,
      pictureNote: args.pictureNote,
      sides: args.sides,
      steps: args.steps,
      plansFor: ['higher_education'],
      faq: args.faq,
      closing: { title: args.closingTitle, lead: 'Pick a time for a 30-minute call, or send us a message.', founderLine: true },
      form: { source: `college-ad-${args.slug}`, request: `Sent from the ${args.jsonLd.trailName.toLowerCase()} page for colleges.`, button: 'Send message', orgLabel: 'College or university' },
      footerLinks: [{ href: '/higher-education', label: 'Everything for higher education' }],
      jsonLd: {
        serviceName: args.jsonLd.serviceName,
        serviceType: args.jsonLd.serviceType,
        audienceType: 'Colleges and universities',
        description: args.jsonLd.description,
        trail: [
          { name: 'For organizations', path: '/for-organizations' },
          { name: 'Higher education', path: '/higher-education' },
          { name: args.jsonLd.trailName, path },
        ],
      },
    },
  }
}

export const ENGAGEMENT = page({
  slug: 'engagement',
  key: 'college_ad_engagement',
  path: '/for-colleges/alumni-engagement',
  headline: 'Give alumni a reason to come back every time their job changes',
  lead: 'Alumni get job search tools, mentors and job search groups under your college’s name. Your office sees who is active, in totals.',
  picture: alumni,
  pictureNote: 'What your alumni relations team sees. Sample data.',
  sides: {
    title: 'Be there when it matters',
    items: [
      { title: 'After a layoff', body: 'You see layoffs near your alumni, so you can reach out early with real help.' },
      { title: 'During a search', body: 'Job search tools, mentors from your alumni and groups that search together.' },
      { title: 'After the new job', body: 'Events, mentor calls and a way to give back to the next person.' },
    ],
  },
  steps: [
    { title: 'Claim your page', body: 'Use a work email at your college’s domain. You become the administrator.' },
    { title: 'Invite alumni', body: 'They join because the tools help when a job changes.' },
    { title: 'See who is active', body: 'Sign-ins, events, mentor calls, coaching and gifts, for alumni who choose to share it.' },
  ],
  faq: [
    { q: 'Why would alumni use it?', a: 'It helps with a layoff, a move or a promotion, under your college’s name.' },
    SHARED_FAQ.counts,
    SHARED_FAQ.claim,
    SHARED_FAQ.crm,
  ],
  closingTitle: 'See it with your own alumni in mind',
  jsonLd: {
    serviceName: 'Alumni engagement workspace for colleges',
    serviceType: 'Alumni engagement',
    description: 'A workspace that gives alumni job search tools, mentors and job-search circles under a college’s name, with activity shown to alumni relations as counts.',
    trailName: 'Alumni engagement',
  },
})

export const OUTCOMES = page({
  slug: 'outcomes',
  key: 'college_ad_outcomes',
  path: '/for-colleges/alumni-outcomes',
  headline: 'Know where your alumni work now, from the alumni themselves',
  lead: 'Alumni answer a short check-in when their job changes. You see who is working, who is between jobs, who moved and who says your college helped, in totals.',
  picture: admin,
  pictureNote: 'What your administrator sees. Sample data.',
  sides: {
    title: 'Outcomes you can stand behind',
    items: [
      { title: 'It comes from alumni', body: 'They tell us about a new job or promotion. We do not scrape or guess.' },
      { title: 'They choose what to share', body: 'Alumni who share job news with you add their title and employer.' },
      { title: 'It goes where you work', body: 'The Institution plan adds reports, exports and a link to your CRM.' },
    ],
  },
  steps: [
    { title: 'Alumni check in', body: 'One question about where they are now, when a job changes.' },
    { title: 'Answers add up', body: 'You see totals for working, between jobs, new employer and helped by your college.' },
    { title: 'You report it', body: 'Export the totals or send them to your CRM.' },
  ],
  faq: [
    { q: 'Where does the data come from?', a: 'From alumni, in a short check-in. We do not scrape or guess.' },
    SHARED_FAQ.counts,
    SHARED_FAQ.claim,
    SHARED_FAQ.crm,
  ],
  closingTitle: 'See what your alumni would tell you',
  jsonLd: {
    serviceName: 'Alumni outcomes reporting for colleges',
    serviceType: 'Alumni outcomes data',
    description: 'Alumni report new jobs and promotions in a short check-in, and a college sees who is working, between jobs or helped by the college, as counts.',
    trailName: 'Alumni outcomes',
  },
})

export const GIVING = page({
  slug: 'giving',
  key: 'college_ad_giving',
  path: '/for-colleges/alumni-giving',
  headline: 'Ask alumni at the right moment, and never when they are out of work',
  lead: 'When an alum shares a new job with your college, your development office hears about it. Alumni between jobs are marked do-not-ask until they are back at work.',
  picture: admin,
  pictureNote: 'What your administrator sees. Sample data.',
  sides: {
    title: 'What your development office gets',
    items: [
      { title: 'A reason to call', body: 'A new vice president title may be the time for a major-gift conversation. A new employer may match gifts.' },
      { title: 'A reason to wait', body: 'An alum who lost a job is marked do-not-ask until that changes.' },
      { title: 'A fund donors understand', body: 'Donors pay for coaching for alumni between jobs. You print a report of how many were helped.' },
    ],
  },
  steps: [
    { title: 'Alumni share job news', body: 'In a short check-in, if they choose to share it with your college.' },
    { title: 'Your office gets a signal', body: 'Upload gifts from your own records to see both together.' },
    { title: 'Report to donors', body: 'Show how many alumni were funded and how many are back at work.' },
  ],
  faq: [
    { q: 'Does this replace prospect research?', a: 'No. It tells you when to look, not how much someone can give.' },
    { q: 'How do we show that it helps giving?', a: 'Reports compare the giving rate of alumni who joined with similar alumni who did not, once both groups have at least 30 people.' },
    SHARED_FAQ.counts,
    SHARED_FAQ.claim,
  ],
  closingTitle: 'Talk through your giving goals',
  jsonLd: {
    serviceName: 'Alumni giving signals for college development',
    serviceType: 'Alumni giving and advancement',
    description: 'A workspace that gives development signals from alumni job news, protects alumni in transition from gift requests, and runs a donor-funded coaching fund with a donor report.',
    trailName: 'Alumni giving',
  },
})

export const CAREER_SERVICES = page({
  slug: 'career-services',
  key: 'college_ad_career_services',
  path: '/for-colleges/alumni-career-services',
  headline: 'Offer alumni the career help your students get, for life',
  lead: 'Run a career platform under your college’s name, so a small team can reach every alum: your services, a list of who needs a conversation, mentors and job search groups.',
  picture: caseload,
  pictureNote: 'What career services sees. Sample data.',
  sides: {
    title: 'More help without a bigger team',
    items: [
      { title: 'Alumni help themselves', body: 'Résumé, applications, networking and skills tools, next to the services you offer.' },
      { title: 'Alumni help each other', body: 'Mentors take calls and people search together in groups you run.' },
      { title: 'Your team helps where it counts', body: 'People who need a conversation are at the top, with the next step beside each name.' },
    ],
  },
  steps: [
    { title: 'List your services', body: 'Appointments, workshops and programs, where alumni can see them.' },
    { title: 'Work your list', body: 'Start with the people who need you most.' },
    { title: 'Add mentors and groups', body: 'Such as a group for mid-career alumni after a layoff.' },
  ],
  faq: [
    { q: 'Do alumni and students pay?', a: 'No, not for the core tools. The Alumni plan and coaching are optional.' },
    { q: 'Can we offer coaching and courses?', a: 'Yes, with the Institution plan. AI training for your career services team is an add-on.' },
    SHARED_FAQ.counts,
    SHARED_FAQ.claim,
  ],
  closingTitle: 'See it with your own services',
  jsonLd: {
    serviceName: 'Lifelong alumni career services for colleges',
    serviceType: 'Career services and alumni workspace',
    description: 'A career platform a college runs under its own name: services listed, a caseload, alumni mentors and job-search circles for alumni at any stage.',
    trailName: 'Alumni career services',
  },
})

export const INTEGRATIONS = page({
  slug: 'integrations',
  key: 'college_integrations',
  path: '/for-colleges/integrations',
  headline: 'Your alumni roster, kept current from the systems you already run',
  lead: `NextChapter connects to ${COLLEGE_INTEGRATIONS.length} systems, including Raiser’s Edge NXT, Slate, Salesforce, Ellucian Banner, Workday Student and Canvas. Your roster updates each night.`,
  note: 'Connections come with the Institution plan. On the free workspace, upload a roster file.',
  picture: admin,
  pictureNote: 'What your administrator sees. Sample data.',
  sides: {
    title: 'You stay in control of the data',
    items: [
      { title: 'We read, and rarely write', body: 'Nothing goes back to your systems unless you turn it on, and then to Raiser’s Edge NXT or Slate alone.' },
      { title: 'Alumni choose to join', body: 'A sync adds people to your roster. It does not sign anyone up.' },
      { title: 'Your flags carry over', body: 'Do-not-contact flags come with each person, and deceased people are left out where your system marks them.' },
    ],
  },
  steps: [
    { title: 'Your administrator connects', body: 'Set up a login for NextChapter in your system and enter it under Roster. We check it, then store it encrypted.' },
    { title: 'The roster syncs each night', body: 'New and changed people come in, with class year, degree and major where you keep them.' },
    { title: 'Job news goes back, if you want it', body: 'With Raiser’s Edge NXT and Slate, news an alum chose to share can go to their record.' },
  ],
  faq: [
    { q: 'What do you write to our systems?', a: 'Nothing, unless you turn it on for Raiser’s Edge NXT or Slate. Then we send what each alum agreed to share, and a do-not-solicit flag while they are between jobs, never the reason.' },
    { q: 'Our system is not on the list. Can we still connect?', a: 'Yes. Any system that exports a spreadsheet can exchange roster and gift files with us.' },
    SHARED_FAQ.counts,
  ],
  closingTitle: 'Talk through connecting your systems',
  jsonLd: {
    serviceName: 'Alumni roster integrations for colleges',
    serviceType: 'CRM and student information system integration',
    description: 'Nightly roster sync from Raiser’s Edge NXT, Slate, Ellucian Banner, Colleague, CRM Recruit and CRM Advance, Workday Student, and Anthology Encompass, Reach and Raise, with optional write-back of shared job news.',
    trailName: 'Integrations',
  },
})

export const FOR_COLLEGES: PortalPageDef[] = [ENGAGEMENT, OUTCOMES, GIVING, CAREER_SERVICES, INTEGRATIONS]
