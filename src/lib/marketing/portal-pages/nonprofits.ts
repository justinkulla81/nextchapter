import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /nonprofits: non-profits, community organizations and research partners. Non-profit and community organizations get the
// same free workspace as workforce organizations (src/lib/plans/provision.ts maps NONPROFIT and FOUNDATION to a
// community organization), so the plans are the workforce plans and the claim works the same way. Research and funding
// partnerships are set up one at a time: no dataset, access terms or outcome is promised here.

const admin = shot('nonprofit-admin-overview', {
  title: 'Admin overview',
  alt: 'An organization admin overview showing active members out of 50, staff, the services the organization lists, and basic counts with small groups held back.',
  why: 'It shows the member limit, the staff and the services you list, so an administrator sees what the workspace holds before anything else.',
})

export const NONPROFITS: PortalPageDef = {
  seo: {
    ...pageSeo('/nonprofits'),
    path: '/nonprofits',
    image: { src: admin.src, width: admin.width, height: admin.height, alt: admin.alt },
  },
  content: {
    analyticsKey: 'nonprofits',
    path: '/nonprofits',
    headline: 'A free workspace for helping job seekers in your community',
    lead: 'Claim your organization’s page and get your own workspace: your services in one place, a sign-up page for every layoff and a roster of up to 50 people. Job seekers get free job search tools.',
    primary: { label: 'Claim your page', href: '#claim' },
    note: 'For non-profits and community organizations.',
    loginHref: PORTALS.workforce.loginHref,
    picture: admin,
    pictureNote: 'What your administrator sees. Sample data.',
    sides: {
      title: 'What each side gets',
      items: [
        { title: 'The people you serve', body: 'Job search tools, jobs near them and the services you offer, in one place.' },
        { title: 'Your staff', body: 'A page to share, a roster and one place to list what you offer.' },
        { title: 'Your board and funders', body: 'Totals of who joined and how active they are. Small groups are held back so nobody can be picked out.' },
      ],
    },
    steps: [
      { title: 'Claim your page', body: 'Enter your work email and confirm the one-time link we send.' },
      { title: 'List your services', body: 'Your workspace is ready when your email matches your organization’s domain.' },
      { title: 'Invite the people you serve', body: 'Add up to 50 people. There is no limit on who joins a layoff sign-up page.' },
    ],
    claim: {
      title: 'Claim your organization’s page',
      lead: 'Find your organization, open its page and choose “Claim this page”. Not listed? Send us a message at the bottom of this page.',
      directory: { path: 'nonprofits', noun: 'non-profit' },
    },
    plansFor: ['workforce'],
    faq: [
      { q: 'Who can claim a page?', a: 'A staff member with a work email at your organization’s domain. If we do not know your domain yet, our team follows up.' },
      { q: 'What do the people we serve pay?', a: 'Nothing for the core job search tools. The Alumni plan and coaching are optional.' },
      { q: 'What does the Program plan add?', a: 'Reporting and exports, a link to your CRM, a larger roster, staff roles, an activity log, coaching and courses, and program reporting we scope with you.' },
      { q: 'We are a researcher or a funder. How do we start?', a: 'Send us a message below and tell us what you want to study or support. We set up each partnership one at a time.' },
    ],
    closing: { title: 'Claim your organization’s page', lead: 'The workspace is free. Researchers, funders and organizations that are not listed: send us a message.' },
    form: { source: 'nonprofits', request: 'Sent from the non-profits page.', button: 'Send message', orgLabel: 'Organization' },
    footerLinks: [
      { href: '/government-workforce', label: 'Workforce and economic development' },
      { href: '/ai-training', label: 'AI training for career services' },
    ],
    jsonLd: {
      serviceName: 'Workspace for non-profits and community organizations',
      serviceType: 'Community organization workspace',
      audienceType: 'Non-profits, community organizations and research partners',
      description:
        'A workspace for non-profits and community organizations: your own page, your services, active members and basic counts, with research partnerships set up one at a time.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Non-profits and community organizations', path: '/nonprofits' },
      ],
    },
  },
}
