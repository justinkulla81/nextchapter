import type { OrgCopy } from '@/lib/capture/pull-copy'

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

export interface BuyerPoint {
  title: string
  body: string
}

export interface BuyerSection {
  id: string
  title: string
  intro?: string
  points: BuyerPoint[]
}

export interface BuyerPageContent {
  key: BuyerPageKey
  path: string
  /** The breadcrumb's last step. */
  crumb: string
  h1: string
  lede: string
  /** The one ask: the NextStepBox, its button "See the demo". */
  box: OrgCopy
  sections: BuyerSection[]
  other: { href: string; label: string }
}

/** Both pages carry this line (owner, 2026-12-21). */
export const ONE_ORGANIZATION_LINE = 'Chamber and economic development in one organization? It’s one program, and you get both sides.'

/** Where "See the demo" goes: the demo builder organizations already use, with the page that sent them. */
export const demoHref = (from: string) => `/demo/workforce?from=${from}`

const box = (from: string, sentence: string): OrgCopy => ({
  org: true,
  headline: 'See it working for a sample region.',
  sentence,
  button: 'See the demo',
  href: demoHref(from),
})

export const CHAMBERS_PAGE: BuyerPageContent = {
  key: 'chambers',
  path: '/for-chambers',
  crumb: 'Chambers of commerce',
  h1: 'Give your members a reason to renew',
  lede: 'A chamber of commerce job board on your own site. Member employers post jobs free, see the full profile of candidates who share it, and hear from your chamber every quarter about what membership did for them.',
  box: box('for-chambers', 'Find your chamber and we build a working demo of your region in under a minute: the board, member employers and the reports. No call needed.'),
  sections: [
    {
      id: 'member-benefits',
      title: 'Member benefits for employers',
      intro: 'What a member employer gets from your job board, at no cost to them.',
      points: [
        { title: 'Post jobs free', body: 'Member employers post their openings on your board without paying, and their jobs from their own career sites show up there too.' },
        { title: 'The Dossier of each candidate who shares it', body: 'A Dossier is a job seeker’s full candidate profile. When someone applies to a member employer and chooses to share it, the employer gets it.' },
        { title: 'A member badge and a member filter', body: 'Members’ jobs carry a member badge, and job seekers can filter the board to member employers only.' },
        { title: 'A quarterly report from your chamber', body: 'Once a quarter each member employer gets a short report under your chamber’s name and colors: their jobs on the board, the views and applications they got, and the Dossiers shared with them.' },
        { title: 'Upgrades on their own', body: 'A member who wants more asks for a paid plan on its own: Hiring, at a member rate you set; Outplacement, for the people it lays off; Learning and development, with AI skills training for its people; or Enterprise, all three together. Your staff do nothing.' },
      ],
    },
    {
      id: 'board',
      title: 'A job board for chamber members, on your site',
      points: [
        { title: 'Every professional job in your region', body: 'Not only the jobs members post: open jobs read from employers’ career sites and checked every day, so the board is worth visiting.' },
        { title: 'Filters people use', body: 'County, industry, level, on-site, hybrid or remote, pay stated, date posted and member employers.' },
        { title: 'Job alerts', body: 'People sign up once and get new jobs in your region that fit them by email.' },
        { title: 'Your name, your address', body: 'We set the board up on your domain and in your branding, and answer your team’s questions.' },
        { title: 'A member directory, if you want one', body: 'Turn on a public directory of your member employers, each with its open jobs.' },
      ],
    },
    {
      id: 'growth',
      title: 'Grow into more as members join',
      points: [
        { title: 'The founding growth path', body: 'For founding chambers, Complete is included once enough of your member employers are active on the board. Complete adds confirmed moves, each member employer’s hiring outcomes and a public monthly jobs report under your name.' },
        { title: 'A presenting sponsor', body: 'Offer a member company the chance to present the program for dates you set. The sponsor is listed first in your member directory as a featured member.' },
      ],
    },
  ],
  other: { href: '/for-economic-development', label: 'What NextChapter offers economic development organizations' },
}

export const EDO_PAGE: BuyerPageContent = {
  key: 'economic_development',
  path: '/for-economic-development',
  crumb: 'Economic development',
  h1: 'Bring talent to your region, and prove it',
  lede: 'A talent attraction platform for economic development organizations: a regional job board on your site, the people it brings in counted for your grant, and the markets you recruit from tracked every month.',
  box: box('for-economic-development', 'Find your organization and we build a working demo of your region in under a minute: the board, the reports and the market tracker. No call needed.'),
  sections: [
    {
      id: 'board',
      title: 'A regional job board for economic development',
      points: [
        { title: 'Every professional job in your region', body: 'Read from employers’ career sites and checked open every day, on your own web address and in your branding.' },
        { title: 'Filters and job alerts', body: 'County, industry, level, remote or on-site, pay stated, open to relocators. People sign up once and get new jobs that fit them by email.' },
        { title: 'Member employers', body: 'Employers you work with post jobs free, carry a member badge and get the Dossier, the full candidate profile, of each applicant who shares it.' },
      ],
    },
    {
      id: 'grant-reporting',
      title: 'Talent recruitment grant reporting',
      points: [
        { title: 'Movers, returners and locals', body: 'Visitors, sign-ups and applications, each split into people moving in, people who lived here before and people already here. Monthly, with a quarterly file ready for your state report.' },
        { title: 'A summary for your board', body: 'Three numbers and one chart each month for your board of directors, under your name.' },
        { title: 'Confirmed moves, with Complete', body: 'Complete adds confirmed moves, the state report built to your application’s metrics, and each member employer’s hiring outcomes.' },
      ],
    },
    {
      id: 'recruit',
      title: 'Recruit where the talent is',
      points: [
        { title: 'A market tracker', body: 'Openings, layoffs, AI exposure and pay for your region against the cities you recruit from, every month.' },
        { title: 'A layoff tracker', body: 'Layoffs in your region and in the industries you follow as they are filed, with your region’s jobs that fit the people affected.' },
        { title: 'Campaigns with tracked links', body: 'Each campaign link is counted from visit to sign-up. One come-home campaign is included: a partner college’s alumni who left the region, invited home in the college’s name. Complete adds as many campaigns as you run, with spend and cost per sign-up.' },
        { title: 'Partner spaces', body: 'A shared space for each county, college and workforce partner you work with: referrals, groups and a feed.' },
      ],
    },
  ],
  other: { href: '/for-chambers', label: 'What NextChapter offers chambers of commerce' },
}

export const BUYER_PAGES = [CHAMBERS_PAGE, EDO_PAGE] as const
