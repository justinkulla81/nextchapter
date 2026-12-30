import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /government-workforce: workforce boards, economic development organizations, chambers and community organizations.
// The proof is live: src/components/organizations/WorkforceNumbers.tsx, read from our own database, is put in by the
// page (a ReactNode does not belong in this file). The free workspace is live (2026-10-24), claimed at
// https://launchyournextchapter.com/prepared/<organization-slug>. No federal indicators, wage-record match or PIRL
// export are claimed anywhere: those are not built.

const admin = shot('workforce-admin-overview', {
  title: 'Admin overview',
  alt: 'A workforce board admin overview showing active members out of 50, staff, the services the board lists, and basic counts with small groups held back.',
  why: 'It shows the member limit, the staff and the services you list, so an administrator sees what the workspace holds before anything else.',
})
const dashboard = shot('workforce-hub-dashboard', {
  title: 'Program dashboard',
  alt: 'A workforce program dashboard showing participants, people active this week, people applying or interviewing, new roles, people kept in the region, seats used and member companies.',
  why: 'Each count says who it covers: participants who joined and, for outcomes, those who chose to share.',
})
const layoffs = shot('workforce-hub-layoffs', {
  title: 'Layoffs with seats',
  alt: 'A list of layoffs where the board gave seats, with workers, seats given and how many signed up, and public notices in the region not yet answered.',
  why: 'A seat gives each affected worker the full job search tools, and you see how many signed up, never who.',
})

/** The workforce workspace screens, in the order the layoff response page shows them (layoffs first). */
export const WORKFORCE_SHOTS = [layoffs, dashboard, admin]

export const WORKFORCE: PortalPageDef = {
  seo: {
    ...pageSeo('/government-workforce'),
    path: '/government-workforce',
    image: { src: dashboard.src, width: dashboard.width, height: dashboard.height, alt: dashboard.alt },
  },
  content: {
    analyticsKey: 'government',
    path: '/government-workforce',
    headline: 'Help the job seekers in your region get back to work',
    lead: 'Claim your organization’s page and get a free workspace: a sign-up page for every layoff, your services in one place and a roster of up to 50 people. Job seekers get free job search tools.',
    primary: { label: 'Claim your page', href: '#claim' },
    secondary: { label: 'See a demo for your region', href: '/demo/workforce' },
    note: 'For workforce boards, economic development organizations and chambers.',
    loginHref: PORTALS.workforce.loginHref,
    picture: dashboard,
    pictureNote: 'What your program team sees. Sample data.',
    sides: {
      title: 'What each side gets',
      items: [
        { title: 'Job seekers', body: 'Job search tools, jobs near them and your services, in one place.' },
        { title: 'Your staff', body: 'One link to share when a layoff hits. There is no limit on how many workers join it.' },
        { title: 'Your program', body: 'Totals of who joined and how active they are. Small groups are held back so nobody can be picked out.' },
      ],
    },
    steps: [
      { title: 'Claim your page', body: 'Enter your work email and confirm the one-time link we send.' },
      { title: 'List your services', body: 'Your workspace is ready when your email matches your organization’s domain.' },
      { title: 'Invite job seekers', body: 'Share a layoff sign-up page, or invite up to 50 people to your roster.' },
    ],
    claim: {
      title: 'Claim your organization’s page',
      lead: 'Find your board, open its page and choose “Claim this page”. Not listed? Send us a message at the bottom of this page.',
      directory: { path: 'workforce-boards', noun: 'workforce board' },
    },
    plansFor: ['workforce'],
    faq: [
      { q: 'Who can claim our page?', a: 'A staff member with a work email at your organization’s domain. If we do not know your domain yet, our team follows up.' },
      { q: 'What do job seekers pay?', a: 'Nothing for the core job search tools. The Alumni plan and coaching are optional.' },
      { q: 'Does this replace our system of record?', a: 'No. NextChapter does not match wage records or produce PIRL files for federal reporting.' },
      { q: 'What does the Program plan add?', a: 'Reporting and exports, a link to your CRM, a larger roster, staff roles, an activity log, coaching and courses, and program reporting we scope with you.' },
    ],
    closing: { title: 'Claim your organization’s page', lead: 'The workspace is free. For the Program plan, or if you are not listed, send us a message.' },
    form: { source: 'government-workforce', request: 'Sent from the workforce page.', button: 'Send message', orgLabel: 'Organization' },
    footerLinks: [
      { href: '/for-rapid-response', label: 'Layoff response' },
      { href: '/for-economic-development', label: 'Economic development' },
      { href: '/for-economic-development#chambers', label: 'Chambers of commerce' },
      { href: '/ai-training', label: 'AI training for career services' },
      { href: '/reports/latest', label: 'White Collar Employment Report' },
    ],
    jsonLd: {
      serviceName: 'Job seeker support for workforce boards and economic development',
      serviceType: 'Workforce development workspace',
      audienceType: 'Workforce boards, economic development organizations and chambers',
      description:
        'A workspace for workforce boards, economic development organizations, chambers and community organizations: your own page, your services, active members and basic counts.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Workforce and economic development', path: '/government-workforce' },
      ],
    },
  },
}
