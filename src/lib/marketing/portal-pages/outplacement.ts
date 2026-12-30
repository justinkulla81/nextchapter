import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { OrgPageExtras } from '@/components/marketing/refresh/OrgPage'
import type { PortalPageDef } from './types'

// /outplacement: the Outplacement section of the employer lifecycle (departing employees). Contract-based and sales-led,
// so every plan says "Talk to us" and there is no self-serve sign-up. The title keeps the page's earlier search title.
// No placement-rate or speed claim for NextChapter (docs/COMPETITIVE_CLAIMS_SUBSTANTIATION.md, rows 18 and 19), and no
// price or cost wording (owner decision 2026-10-23).

const reporting = shot('outplacement-reporting', {
  title: 'Reporting for HR',
  alt: 'An outplacement reporting view for a sample cohort showing seats, activated seats, activation rate, engagement and time to placement by function and level.',
  why: 'Reporting is in aggregate, so HR sees how the program is running without any individual being identifiable from the numbers.',
})
const roster = shot('outplacement-roster', {
  title: 'Roster',
  alt: 'An outplacement roster grouped by cohort showing who holds a seat, whether it is activated, invited or not yet invited, and when the term ends.',
  why: 'It shows who holds a seat and whether the seat is in use. It never shows anyone’s activity, grade or progress.',
})
const compliance = shot('outplacement-compliance', {
  title: 'Compliance record',
  alt: 'A compliance record for one seat with the contract term, enrollment, activation and placement dates and a statement that it holds no job search activity.',
  why: 'Legal gets a record for each seat showing the outplacement benefit was made available, and it holds no job search, assessment or engagement detail.',
})

export const OUTPLACEMENT_SHOTS = [reporting, roster, compliance]

export const OUTPLACEMENT: PortalPageDef = {
  seo: {
    ...pageSeo('/outplacement'),
    path: '/outplacement',
    image: { src: reporting.src, width: reporting.width, height: reporting.height, alt: reporting.alt },
  },
  content: {
    analyticsKey: 'outplacement',
    path: '/outplacement',
    eyebrow: 'Outplacement for US reductions',
    headline: 'Give everyone you let go a real path to their next job',
    subhead: 'Each person gets coaching, a weekly plan and jobs that fit. You see totals, never what one person is doing.',
    primary: { label: 'Start a pilot', href: '#talk' },
    secondary: { label: 'Get the vendor scorecard', href: '/rfp-template' },
    founderLine: true,
    primaryNote: 'Up to 10 people at no charge.',
    loginHref: PORTALS.outplacement.loginHref,
    parent: { href: '/employers', label: 'For employers' },
    proof: {
      kind: 'sample',
      heading: 'What your HR team sees',
      intro: 'This is reporting for a cohort as an HR team opens it. Northwind Foods and the numbers are invented.',
    },
    visuals: [reporting, roster, compliance],
    steps: [
      { title: 'Tell us about the reduction', body: 'We set up a pilot with you, then agree the plan, the seats and the term by contract.' },
      { title: 'Invite the people leaving', body: 'Add them one at a time or upload a list. Each person gets an invitation.' },
      { title: 'Follow the program', body: 'See the totals and download the record for each seat when legal needs it.' },
    ],
    plansFor: ['outplacement'],
    plansIntro: 'Outplacement is set up by contract, and each plan below is a starting point we scope with you. Talk to us about it.',
    faq: [
      { q: 'What can HR see about each person?', a: 'Who holds a seat and whether it is in use. HR never sees anyone’s activity, grade or progress.' },
      { q: 'Do you publish a placement rate?', a: 'No. We do not state a placement rate or a speed until we have outcome data to back it.' },
      { q: 'What happens when the contract ends?', a: 'Each person keeps their profile, their references and an alumni account. Your access to reporting ends.' },
      { q: 'Do you cover reductions outside the United States?', a: 'NextChapter is built for reductions in the United States. For many countries at once, a global provider may fit better.' },
      { q: 'Where can I read about security and data handling?', a: 'On https://launchyournextchapter.com/security, which includes our current SOC 2 status.' },
    ],
    finalCta: {
      title: 'Start with a pilot',
      intro: 'Up to 10 people at no charge. We reply by email to set up a call.',
      form: { audience: 'ORGANIZATION', source: 'outplacement', heading: 'Start a pilot' },
    },
    footerLinks: [
      { href: '/employers', label: 'For employers' },
      { href: '/vs', label: 'Compare providers' },
      { href: '/insights', label: 'Insights' },
      { href: '/ai-training', label: 'AI training for your people' },
    ],
    jsonLd: {
      serviceName: 'Outplacement',
      serviceType: 'Outplacement',
      audienceType: 'Employers with departing employees',
      description:
        'Outplacement for departing employees: coaching, a structured plan, an agentic job search and networking, AI retraining and career pivots for each person, reporting in counts for HR and a compliance record for each seat for legal.',
      trail: [
        { name: 'For employers', path: '/employers' },
        { name: 'Outplacement', path: '/outplacement' },
      ],
    },
  },
}

/** What /outplacement adds in the 2027 look (src/components/marketing/refresh/OrgPage.tsx). */
export const OUTPLACEMENT_EXTRAS: OrgPageExtras = {
  loginHref: PORTALS.outplacement.loginHref ?? '/employer/login',
  pictureNote: 'What your HR team sees. Sample data.',
  sides: {
    title: 'Built for all three sides of a layoff',
    items: [
      { title: 'The person leaving', body: 'Coaching, a plan for each week, AI training, and new directions if their old role is shrinking. Their profile and references stay theirs.' },
      { title: 'Your HR team', body: 'Seats, activation and engagement, in totals. Small groups are held back so nobody can be picked out.' },
      { title: 'Your legal team', body: 'A record for each seat showing the benefit was offered. It holds nothing about anyone’s job search.' },
    ],
  },
  form: { source: 'outplacement', request: 'Asked to start an outplacement pilot from the outplacement page. (This form has no message box.)', button: 'Start a pilot' },
}
