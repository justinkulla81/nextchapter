import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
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
    headline: 'Outplacement built for today’s job market',
    subhead:
      'Each person leaving gets coaching, a structured plan, an agentic job search and networking, AI retraining, and a way into a new career or fractional work if their old role is shrinking. HR sees counts, never individuals. Legal gets a compliance record for each seat.',
    primary: { label: 'Get the vendor scorecard', href: '#free' },
    secondary: { label: 'Start a pilot', href: '#talk' },
    founderLine: true,
    primaryNote: 'The scorecard is the eight questions to ask every outplacement vendor, with a sheet to compare the answers. Use it on us too.',
    loginHref: PORTALS.outplacement.loginHref,
    parent: { href: '/employers', label: 'For employers' },
    proof: {
      kind: 'sample',
      heading: 'What your HR team sees',
      intro: 'This is reporting for a cohort as an HR team opens it. Northwind Foods and the numbers are invented.',
    },
    visuals: [reporting, roster, compliance],
    steps: [
      {
        title: 'Start a pilot',
        body: 'Tell us about the reduction you are planning. We set up a pilot of up to 10 seats at no charge, then scope the full program with you by contract: the plan, the number of seats and the term.',
      },
      {
        title: 'Enroll the people leaving',
        body: 'Add people one at a time or upload a list. Each person gets an invitation, a seat and a Dossier that is theirs to keep.',
      },
      {
        title: 'Track the program and keep the record',
        body: 'Follow seats and engagement in counts, and download the compliance record for each seat for your legal team.',
      },
    ],
    plansFor: ['outplacement'],
    plansIntro: 'Outplacement is set up by contract, and each plan below is a starting point we scope with you. Talk to us about it.',
    faq: [
      {
        q: 'What does each person get?',
        a: 'Coaching and a structured plan for their search. An agentic job search and networking that finds the people they already know at the companies they are targeting and drafts the note, for them to send. AI retraining. If their old role is shrinking, the roles their experience carries into and where those are hiring, plus interim and fractional work. Every opening is flagged when the employer has recently filed layoffs or the role is highly exposed to AI.',
      },
      {
        q: 'What does the pilot include?',
        a: 'Up to 10 seats at no charge for a reduction you are planning, with the seats, Dossiers, HR reporting and compliance records described on this page. If it fits, we scope the full program with you by contract.',
      },
      {
        q: 'Do you publish a placement rate?',
        a: 'No. We do not state a placement rate or a speed until we have outcome data to back it. Reporting shows seats, activation and engagement for your own cohorts, and time to placement once enough people have recorded a placement.',
      },
      {
        q: 'What can HR see about each person?',
        a: 'Who holds a seat and whether it is in use. HR never sees anyone’s activity, grade or progress. Reporting is in aggregate, and small cohorts are held back, rounded or reported quarterly so no individual can be identified.',
      },
      {
        q: 'What does legal get?',
        a: 'A record for each seat showing the outplacement benefit was made available and, where dated, activated or placed. It holds no job search, assessment or engagement detail.',
      },
      {
        q: 'What happens to a person’s access when the contract ends?',
        a: 'The Dossier, the references and an alumni account stay theirs. Your company’s reporting access ends with the contract term.',
      },
      {
        q: 'Do you cover a reduction across many countries?',
        a: 'NextChapter is built for reductions in the United States. If you are reducing across many countries with local labor-law needs, a provider with a global footprint may fit better.',
      },
      {
        q: 'Where can I read about security and data handling?',
        a: 'On https://launchyournextchapter.com/security, which includes our current SOC 2 status.',
      },
    ],
    asset: 'outplacement-rfp-kit',
    finalCta: {
      title: 'Run your next reduction as a pilot',
      intro: 'Tell us about the reduction you are planning or the program you run. We will set up a pilot of up to 10 seats at no charge and show the reporting and the compliance record on your own seat count. Or ask for 15 minutes this week.',
      form: { audience: 'ORGANIZATION', source: 'outplacement', heading: 'Start a pilot' },
    },
    footerLinks: [
      { href: '/employers', label: 'For employers' },
      { href: '/vs', label: 'Compare providers' },
      { href: '/rfp-template', label: 'RFP template' },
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
