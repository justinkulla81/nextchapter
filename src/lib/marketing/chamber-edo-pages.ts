import type { OrgPageItem, PortalVisual } from './portal-pages/types'
import { shot } from './screenshots'

// The buyer page for economic development organizations and chambers of commerce: https://launchyournextchapter.com/for-economic-development.
// Chambers had a page of their own until 2026-12-30, when the owner approved merging it into this one; /for-chambers forwards to #chambers.
// Pure copy, no database: the page is static. No prices and no figures. Every claim is something the shipped product does:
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

export interface BuyerPageContent {
  key: string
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
  sections: { id: string; title: string; items: OrgPageItem[]; note?: string }[]
  closing: { title: string; lead: string }
}

/** The page carries this line (owner, 2026-12-21). */
const ONE_ORGANIZATION_LINE = 'Chamber and economic development in one organization? It’s one program, and you get both sides.'

const board = shot('region-board-filters', {
  title: 'Regional job board',
  alt: 'A regional job board’s filters: roles, county, industry, pay, level, where you work, and member employers, each with a count of jobs.',
  why: 'Job seekers narrow every open job in the region, and can show member employers alone.',
})

export const EDO_PAGE: BuyerPageContent = {
  key: 'economic_development',
  path: '/for-economic-development',
  crumb: 'Economic development and chambers',
  h1: 'Bring talent to your region, and prove it',
  lead: 'For economic development organizations and chambers of commerce: a regional job board on your site, a count of the people it brings in, and reports for your board, your grant and your members.',
  demo: { label: 'See the demo', href: '/demo/workforce?from=for-economic-development' },
  note: 'We build it for your region in under a minute. No call needed.',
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
    {
      id: 'chambers',
      title: 'Chambers: give your members a reason to renew',
      items: [
        { title: 'Free job posts', body: 'Their jobs carry a member badge, and job seekers can filter the board to members. Jobs on their own career sites show up too.' },
        { title: 'Full candidate profiles', body: 'When someone applies and chooses to share their profile, the employer sees all of it.' },
        { title: 'A report from you', body: 'Each quarter, under your name: their jobs, views, applications and the profiles shared with them.' },
      ],
      note: `${ONE_ORGANIZATION_LINE} For founding chambers, Complete is included once enough members are active.`,
    },
  ],
  closing: { title: 'See it for your own region', lead: 'Find your organization or chamber and we build a working demo in under a minute.' },
}
