// The regional program's two packages, Essentials and Complete (owner, 2026-12-21), as ONE list. The "Your plan" page draws its three
// columns from it, and every Complete-only report and page is gated by it: move an item to another column here and the page, the
// "Complete" labels and the previews all follow. Pure and client-safe.
//
// Who is gated: a chamber or economic development organization (the regional program, ./program-org-types.ts). A demo shows everything, with a quiet "Complete" label
// on the Complete parts; a real organization without Complete sees a short preview of a Complete part ("Part of Complete — ask us");
// on Complete (enabledFeatures.partnerPackage = 'complete', set by NextChapter support) everything opens. Other organizations
// (workforce boards, colleges, community organizations) are not gated by this list.

import { partnerBenefitsOn, type PartnerOrgInput } from './partner-benefits'
import { isRegionalProgramOrg } from './program-org-types'

export type PlanColumn = 'asked' | 'included' | 'complete'

export const PLAN_COLUMNS: { key: PlanColumn; title: string; line: string }[] = [
  { key: 'asked', title: 'What you asked for', line: 'The job board you wanted, set up and supported.' },
  { key: 'included', title: 'Included', line: 'Everything else that comes with your board today, at no extra cost.' },
  { key: 'complete', title: 'With Complete', line: 'What the Complete package adds for proving and growing the program.' },
]

export interface PlanItem {
  key: string
  label: string
  /** One line on what it does: shown on the plan page and on a Complete item's preview. */
  line: string
  column: PlanColumn
  /** Where it lives in the portal, after the organization's base path ("hub/boardcuration", "workforce-hub/board?r=grant"); null: no page. */
  href: string | null
  /** Reports in Workforce Hub › Reports this item is (edo-reports.ts keys, plus 'partner' and the 'campaign-cost' section). */
  reports?: string[]
  /** Portal pages this item is ("workspace:tab"). */
  tabs?: string[]
}

export const PLAN_ITEMS: PlanItem[] = [
  // ── What you asked for ──
  { key: 'board', column: 'asked', label: 'The job board on your site, with filters', line: 'Every open job in your region on your own web address, checked open on employers’ career sites, with filters people use.', href: 'hub/boardcuration', tabs: ['hub:boardcuration', 'hub:regionjobs'] },
  { key: 'alerts', column: 'asked', label: 'Job alerts', line: 'People sign up once and get new jobs in your region that fit them by email.', href: 'hub/regionjobs' },
  { key: 'setup', column: 'asked', label: 'Setup and support', line: 'We set the board up on your domain and in your branding, and answer your team’s questions.', href: 'workforce-hub/branding' },

  // ── Included ──
  { key: 'market', column: 'included', label: 'Market tracker', line: 'Openings, layoffs, AI exposure and pay for your region against the markets you recruit from, every month.', href: 'workforce-hub/board?r=market', reports: ['market'], tabs: ['hub:region', 'hub:hiring', 'hub:compare', 'hub:aiwork'] },
  { key: 'layoffs', column: 'included', label: 'Layoff tracker and alerts', line: 'Layoffs in your region and in the industries you follow as they are filed, with the region’s jobs that fit the people affected.', href: 'hub/industries', tabs: ['hub:industries'] },
  { key: 'directory', column: 'included', label: 'Employer directory', line: 'Your member employers in a public directory, each with its plan and open jobs.', href: 'hub/plans', tabs: ['hub:plans', 'hub:companies'] },
  { key: 'skills', column: 'included', label: 'Skills in demand', line: 'What your region’s open jobs ask for, and where the gaps are.', href: 'hub/skillsgap', tabs: ['hub:skillsgap', 'hub:talent'] },
  { key: 'essentials-reporting', column: 'included', label: 'Essentials reporting', line: 'Visitors and where they came from, sign-ups and applications, each split into movers, returners and locals, monthly, with a quarterly CSV ready for your state report.', href: 'workforce-hub/board?r=activity', reports: ['activity', 'attraction', 'campaign'] },
  { key: 'employer-notices', column: 'included', label: 'Member employers: posting, badge, applicant Dossiers', line: 'Member employers post jobs free, carry a member badge, and get the Dossier (candidate profile) of each of your people who applies and shares it.', href: 'hub/employerjobs', tabs: ['hub:employerjobs'] },
  { key: 'partner-spaces', column: 'included', label: 'Partner spaces', line: 'A shared space for each college, provider and group you work with: referrals, groups and a feed.', href: 'partner-hub' },
  { key: 'board-summary', column: 'included', label: 'Monthly board summary', line: 'Three numbers and one chart for your board of directors, under your name.', href: 'workforce-hub/board?r=board', reports: ['board'] },
  { key: 'come-home', column: 'included', label: 'One come-home campaign', line: 'One partner college’s alumni who left the region, invited home in the college’s name.', href: 'workforce-hub/board?r=campaign' },
  { key: 'relocation-suggestions', column: 'included', label: 'Relocation suggestions in your tracked markets', line: 'Job seekers on NextChapter in the markets you follow who would move are shown your region.', href: 'workforce-hub/board?r=campaign' },
  { key: 'recruit-layoffs', column: 'included', label: 'Recruiting where the layoffs are', line: 'When employers in the cities you recruit from lay people off, our public layoff pages there show your region’s open jobs that fit them, with a link to your board.', href: 'workforce-hub/board?r=recruiting', reports: ['recruiting'] },
  { key: 'grant-alerts', column: 'included', label: 'Grant opportunity alerts', line: 'Grants and funding your organization can apply for, as they open.', href: 'workforce-hub/grantlist', tabs: ['wfhub:grantlist'] },
  // src/lib/workforce/member-value-report.ts: a section in each member employer's employer email once a quarter; the portal page lists who got it.
  { key: 'member-value', column: 'included', label: 'Member value report (quarterly, to each member employer)', line: 'Each member employer gets a quarterly report of what membership did for it: views, applications and the Dossiers shared with it.', href: 'hub/membervalue', tabs: ['hub:membervalue'] },
  { key: 'founding-partner', column: 'included', label: 'Founding partner: case study, introductions to other regions, grant alerts and support for your next applications', line: 'As a founding partner you get a published case study, introductions to other regions, grant alerts and help with your next applications.', href: null },

  // ── With Complete ──
  { key: 'advanced-reporting', column: 'complete', label: 'Advanced reporting', line: 'Confirmed moves, the state report built to your application’s metrics, and each member employer’s hiring outcomes.', href: 'workforce-hub/board?r=grant', reports: ['grant', 'movers', 'employer'] },
  { key: 'campaigns', column: 'complete', label: 'Unlimited campaigns with cost per mover', line: 'As many campaign links as you run, each with its spend and cost per sign-up.', href: 'workforce-hub/board?r=campaign', reports: ['campaign-cost'] },
  { key: 'newcomers', column: 'complete', label: 'Newcomer welcome and introductions', line: 'A welcome page for people moving here, and introductions to employers and partners for the people your partners flag.', href: 'hub/newcomers', tabs: ['hub:newcomers', 'hub:relocators'] },
  { key: 'layoff-response', column: 'complete', label: 'Layoff response', line: 'Seats, outreach and outcomes for people laid off in your region, and how many stayed.', href: 'hub/report', tabs: ['hub:report', 'hub:local', 'hub:responses', 'hub:layoffs'] },
  { key: 'jobs-report', column: 'complete', label: 'Public monthly jobs report', line: 'A monthly jobs report for your region under your name, with public comparison pages that credit you.', href: 'workforce-hub/board?r=partner', reports: ['partner'] },
]

export const planItemsIn = (c: PlanColumn) => PLAN_ITEMS.filter((i) => i.column === c)

/** The Complete item a report (or report section) belongs to, or null when it is in Essentials. */
export const completeItemForReport = (report: string): PlanItem | null => PLAN_ITEMS.find((i) => i.column === 'complete' && i.reports?.includes(report)) ?? null

/** The Complete item a portal page belongs to, or null. */
export const completeItemForTab = (workspace: string, tab: string): PlanItem | null => PLAN_ITEMS.find((i) => i.column === 'complete' && i.tabs?.includes(`${workspace}:${tab}`)) ?? null

/**
 * How Complete parts behave for this organization: 'na' (not a chamber or economic development organization: not gated), 'on' (Complete is
 * switched on), 'demo' (a demo: shown, with a quiet "Complete" label), 'off' (a preview with "Part of Complete — ask us").
 */
export type CompleteMode = 'na' | 'on' | 'demo' | 'off'
export function completeMode(o: PartnerOrgInput): CompleteMode {
  if (!isRegionalProgramOrg(o.orgType)) return 'na'
  if (o.isDemo) return 'demo'
  return partnerBenefitsOn(o) ? 'on' : 'off'
}

/** Whether a Complete part shows in full. */
export const completeOpen = (m: CompleteMode) => m !== 'off'

/** The PostHog event when a Complete item is opened from the plan page. */
export const PLAN_COMPLETE_EVENT = 'plan_complete_item_viewed'

/** An item's address in this organization's portal (a Complete page shows its own preview when Complete is off). */
export const planHref = (base: string, item: PlanItem) => (item.href ? `${base}/${item.href}` : null)
