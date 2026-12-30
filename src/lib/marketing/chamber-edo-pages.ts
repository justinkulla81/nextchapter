import type { OrgPageItem, PortalVisual } from './portal-pages/types'
import { shot } from './screenshots'

// The two buyer pages for chambers of commerce and economic development organizations (owner-approved plan, 2026-12-21):
// https://launchyournextchapter.com/for-chambers and https://launchyournextchapter.com/for-economic-development.
// Pure copy, no database: each page is static. No prices and no figures. Every claim is something the shipped product does:
//   - the board on the organization's site, filters, job alerts, setup (src/lib/regions/plan-items.ts, "What you asked for")
//   - member employers post free, carry a member badge, get applicants' Dossiers; the "Member employers" board filter
//     (plan-items 'employer-notices', region-board.ts BOARD_TOGGLES)
//   - the quarterly member value report under the organization's name, with a link to post a job or upgrade (#2143, #2146)
//   - a member rate the organization sets and the public member directory, sponsors first as "Featured member"
//     (src/lib/workforce/chamber-rules.ts, MemberDirectory.tsx)
//   - movers, returners and locals, quarterly CSV for the state report (plan-items 'essentials-reporting', #2147)
//   - market tracker, layoff tracker, campaigns, come-home campaign, partner spaces, board summary (plan-items 'included')
//   - confirmed moves, the state report built to the application's metrics, unlimited campaigns (plan-items 'complete')
// The founding growth path (Complete included once enough member employers are active) is stated without a number.

export type BuyerPageKey = 'chambers' | 'economic_development'

export interface BuyerPageContent {
  key: BuyerPageKey
  path: string
  /** The breadcrumb's last step. */
  crumb: string
  h1: string
  lead: string
  /** The page's one action: the demo builder organizations already use, with the page that sent them. */
  demo: { label: string; href: string }
  note: string
  picture: PortalVisual
  pictureNote: string
  sections: { id: string; title: string; items: OrgPageItem[] }[]
  closing: { title: string; lead: string }
  other: { href: string; label: string }
}

/** Both pages carry this line (owner, 2026-12-21). */
export const ONE_ORGANIZATION_LINE = 'Chamber and economic development in one organization? It’s one program, and you get both sides.'

const demo = (from: string) => ({ label: 'See the demo', href: `/demo/workforce?from=${from}` })
const NOTE = 'We build it for your region in under a minute. No call needed.'

const board = shot('region-board-filters', {
  title: 'Regional job board',
  alt: 'A regional job board’s filters: roles, county, industry, pay, level, where you work, and member employers, each with a count of jobs.',
  why: 'Job seekers narrow every open job in the region, and can show member employers alone.',
})

export const CHAMBERS_PAGE: BuyerPageContent = {
  key: 'chambers',
  path: '/for-chambers',
  crumb: 'Chambers of commerce',
  h1: 'Give your members a reason to renew',
  lead: 'A job board on your chamber’s own site. Members post jobs free, and every quarter you show each one what membership did for them.',
  demo: demo('for-chambers'),
  note: NOTE,
  picture: board,
  pictureNote: 'The filters on a chamber’s job board. Sample jobs.',
  sections: [
    {
      id: 'member-benefits',
      title: 'What each member gets',
      items: [
        { title: 'Free job posts', body: 'Their jobs carry a member badge, and job seekers can filter the board to members. Jobs on their own career sites show up too.' },
        { title: 'Full candidate profiles', body: 'When someone applies and chooses to share their profile, the employer sees all of it.' },
        { title: 'A report from you', body: 'Each quarter, under your name: their jobs, views, applications and the profiles shared with them.' },
      ],
    },
    {
      id: 'board',
      title: 'What your chamber gets',
      items: [
        { title: 'A board worth visiting', body: 'Every professional job in your region, read from employers’ career sites and checked every day. People can sign up for job alerts.' },
        { title: 'Your name on it', body: 'We set it up on your web address with your branding, and answer your team’s questions. Add a public member directory if you want one.' },
        { title: 'Room to grow', body: 'Name a presenting sponsor, and let members ask for hiring, outplacement or training plans on their own. Your staff do nothing.' },
      ],
    },
    {
      id: 'growth',
      title: 'How it works',
      items: [
        { title: 'See your demo', body: 'Find your chamber and look around: the board, the members and the reports.' },
        { title: 'Put it on your site', body: 'We set up the board and you invite your members.' },
        { title: 'Grow into Complete', body: 'For founding chambers, Complete is included once enough members are active. It adds confirmed moves, hiring outcomes and a public monthly jobs report.' },
      ],
    },
  ],
  closing: { title: 'See it for your own region', lead: 'Find your chamber and we build a working demo in under a minute.' },
  other: { href: '/for-economic-development', label: 'What economic development organizations get' },
}

export const EDO_PAGE: BuyerPageContent = {
  key: 'economic_development',
  path: '/for-economic-development',
  crumb: 'Economic development',
  h1: 'Bring talent to your region, and prove it',
  lead: 'A regional job board on your site, a count of the people it brings in for your grant report, and a monthly look at the cities you recruit from.',
  demo: demo('for-economic-development'),
  note: NOTE,
  picture: board,
  pictureNote: 'The filters on a regional job board. Sample jobs.',
  sections: [
    {
      id: 'board',
      title: 'Bring people in',
      items: [
        { title: 'Every professional job in your region', body: 'Read from employers’ career sites and checked every day, on your own web address. Employers you work with post free.' },
        { title: 'Campaigns you can count', body: 'Each link is followed from visit to sign-up. One come-home campaign is included, sent with a partner college to alumni who left.' },
        { title: 'Partners in one place', body: 'A shared space for each county, college and workforce partner you work with.' },
      ],
    },
    {
      id: 'grant-reporting',
      title: 'Prove it to your board and your grant',
      items: [
        { title: 'Who is moving in', body: 'Visitors, sign-ups and applications, split into newcomers, people coming home and people already here.' },
        { title: 'Ready to report', body: 'A quarterly file for your state report, and three numbers and one chart each month for your board.' },
        { title: 'Confirmed moves', body: 'Complete adds confirmed moves, a state report built to your application’s metrics and each employer’s hiring outcomes.' },
      ],
    },
    {
      id: 'recruit',
      title: 'Know where to recruit',
      items: [
        { title: 'Compare cities', body: 'Openings, layoffs, AI exposure and pay, your region against the cities you recruit from.' },
        { title: 'Layoffs as they are filed', body: 'In your region and in the industries you follow, with your jobs that fit the people affected.' },
        { title: 'Job alerts', body: 'People sign up once and get new jobs in your region that fit them.' },
      ],
    },
  ],
  closing: { title: 'See it for your own region', lead: 'Find your organization and we build a working demo in under a minute.' },
  other: { href: '/for-chambers', label: 'What chambers of commerce get' },
}

export const BUYER_PAGES = [CHAMBERS_PAGE, EDO_PAGE] as const
