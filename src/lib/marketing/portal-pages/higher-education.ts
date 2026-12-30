import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /higher-education: career services, alumni relations, development, executive education and administration.
// The free workspace is live (2026-10-24): a staff member claims the institution's page at
// https://launchyournextchapter.com/prepared/<organization-slug> with a work email at the institution's domain.
// Plans come from src/lib/marketing/plans.ts. Nothing here states an amount.

const admin = shot('higher-education-admin-overview', {
  title: 'Admin overview',
  alt: 'A college admin overview showing active members out of 50, staff, the services the college lists for its members, and basic counts with small groups held back.',
  why: 'It shows the limit, the staff and the services you list, so an administrator sees what the workspace holds before anything else. Small groups are held back so no one can be picked out.',
})
const alumni = shot('higher-education-alumni-workspace', {
  title: 'Alumni relations',
  alt: 'The alumni relations workspace showing member counts, layoff alerts near alumni and jobs posted for alumni.',
  why: 'Layoff alerts are matched to where your alumni live, so you can reach out early, and alumni jobs are shown to your alumni.',
})
const caseload = shot('higher-education-career-caseload', {
  title: 'Career services caseload',
  alt: 'A career services caseload listing each person with class year, status, last contact and the next step.',
  why: 'People who need a conversation are listed at the top, with the next step beside each name, so the hour goes to them.',
})

/** The three workspace screens, shared with the ad landing pages in for-colleges.ts. */
export const HIGHER_ED_SHOTS = { admin, alumni, caseload }

export const HIGHER_EDUCATION: PortalPageDef = {
  seo: {
    ...pageSeo('/higher-education'),
    path: '/higher-education',
    image: { src: admin.src, width: admin.width, height: admin.height, alt: admin.alt },
  },
  content: {
    analyticsKey: 'higher_education',
    path: '/higher-education',
    headline: 'Support every alum and student in their next career move',
    lead: 'Claim your college’s page and get a free workspace: your own page, your services and a roster of up to 50 people. Your students and alumni get free job search tools.',
    primary: { label: 'Claim your page', href: '#claim' },
    note: 'You need a work email at your college’s domain.',
    loginHref: PORTALS.higher_education.loginHref,
    picture: admin,
    pictureNote: 'What your administrator sees. Sample data.',
    sides: {
      title: 'One workspace for three offices',
      items: [
        { title: 'Career services', body: 'The people who need a conversation are at the top, with the next step beside each name.', link: { label: 'For career services', href: '/for-colleges/alumni-career-services' } },
        { title: 'Alumni relations', body: 'Layoff alerts near your alumni, jobs posted for them and a reason to come back.', link: { label: 'For alumni relations', href: '/for-colleges/alumni-engagement' } },
        { title: 'Development', body: 'Know when an alum shares good news, and never ask for a gift while they are out of work.', link: { label: 'For development', href: '/for-colleges/alumni-giving' } },
      ],
    },
    steps: [
      { title: 'Claim your page', body: 'Enter your work email and confirm the one-time link we send.' },
      { title: 'List your services', body: 'Your workspace is ready when your email matches your college’s domain.' },
      { title: 'Invite alumni and students', body: 'See who joined and how active they are, in totals.' },
    ],
    claim: {
      title: 'Claim your college’s page',
      lead: 'Find your college, open its page and choose “Claim this page”. Not listed? Send us a message at the bottom of this page.',
      directory: { path: 'higher-education', noun: 'college or university' },
    },
    plansFor: ['higher_education'],
    faq: [
      { q: 'Who can claim our page?', a: 'A staff member with a work email at your college’s domain. If we do not know your domain yet, our team follows up.' },
      { q: 'What do students and alumni get?', a: 'Free tools: a résumé studio, a job application tracker, a networking list, a skills assessment and their Market Reality Report. They also see the services you list.' },
      { q: 'Do alumni and students pay?', a: 'No, not for the core tools. The Alumni plan and coaching are optional.' },
      { q: 'What do we see about each person?', a: 'Totals. Small groups are held back so no one can be picked out.' },
      { q: 'What does the Institution plan add?', a: 'Reporting and exports, a link to your CRM, a larger roster, staff roles, an activity log, and coaching and courses for your members.' },
    ],
    closing: { title: 'Claim your college’s page', lead: 'The workspace is free. For the Institution plan, or if your college is not listed, send us a message.' },
    form: { source: 'higher-education', request: 'Sent from the higher education page.', button: 'Send message', orgLabel: 'College or university' },
    footerLinks: [
      { href: '/for-colleges/alumni-outcomes', label: 'Alumni outcomes' },
      { href: '/for-colleges/integrations', label: 'Integrations' },
      { href: '/reports/latest', label: 'White Collar Employment Report' },
    ],
    jsonLd: {
      serviceName: 'Alumni and student career workspace for colleges',
      serviceType: 'Career services and alumni workspace',
      audienceType: 'Colleges and universities',
      description:
        'A workspace for career services, alumni relations, development and executive education: your own page, your services, active members and basic counts.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Higher education', path: '/higher-education' },
      ],
    },
  },
}
