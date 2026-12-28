// The kinds of item in an organization's "What's happening" feed and bell (src/lib/notifications/org-notifications.ts).
// Client-safe: the feed's filters and the bell read these too. A build that writes a new kind adds it here, so the filter it
// shows under and its default priority are decided in one place.

/** AI budget notices. No longer written (owner, 2026-12-21: the AI budget is internal and its notices go to NextChapter's admins); kept so the type stays readable. */
export const AI_BUDGET_KINDS = ['ai_budget_80', 'ai_budget_100', 'ai_downshifted', 'ai_overage_block', 'ai_budget_paused'] as const
export type AiBudgetKind = (typeof AI_BUDGET_KINDS)[number]

export const ORG_NOTIFICATION_KINDS = [
  // A new WARN notice in the organization's region or a market it tracks.
  'layoff',
  // A member company posted a job that waits for the organization's review; a job posted through it went live.
  'job_waiting',
  'job_live',
  // The region board's open job count moved since yesterday.
  'jobs_count',
  // Someone joined the organization (welcome flow).
  'member_joined',
  // A campaign link's first visit, first sign-up and milestones (10, 50, 100).
  'campaign_visit',
  'campaign_signup',
  // A partner accepted an invitation or claimed its page.
  'partner_joined',
  // A new grant or funding opportunity the organization could apply for.
  'funding',
  // Relocator handoffs (a partner or employer flagged someone moving here) and rapid response milestones.
  'relocator_intro',
  'rapid_response',
  // A layoff anywhere in the country in an industry the organization tracks (industry tracking).
  'industry_layoff',
  // A mover asked to talk to the organization from its newcomer welcome page.
  'newcomer_intro',
  // A partner, employer or colleague it invited finished their setup (program builder).
  'invite_setup_finished',
  // Move verification: the first move confirmed by address; an employer answered about a reported hire. Never names a person.
  'move_first_confirmed',
  'move_employer_answered',
  // A member company pledged to consider relocating candidates, or a job was opened to relocators (relocation network).
  'relocation_network',
  // A college's "Come home" alumni campaign: its first alum who signed up, and its first alum who moved home (src/lib/alumni).
  'alumni_signup',
  'alumni_moved',
  // A region partner's monthly jobs report under its name is ready to download (partner benefits, src/lib/regions/partner-benefits.ts).
  'partner_report',
  // "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): the first job seeker who asked for help moving. Never names them.
  'suggested_relocation',
  ...AI_BUDGET_KINDS,
] as const
export type OrgNotificationKind = (typeof ORG_NOTIFICATION_KINDS)[number]

export const isOrgNotificationKind = (k: string): k is OrgNotificationKind => (ORG_NOTIFICATION_KINDS as readonly string[]).includes(k)

export type OrgNotificationPriority = 'normal' | 'action'

/** Kinds that ask staff to do something, so they show under "Needs you". A writer can still raise any one item to 'action'. */
const ACTION_KINDS: ReadonlySet<string> = new Set<OrgNotificationKind>(['layoff', 'job_waiting', 'relocator_intro', 'industry_layoff', 'newcomer_intro', 'ai_budget_100', 'ai_downshifted', 'ai_overage_block', 'ai_budget_paused'])

export const defaultPriority = (kind: string): OrgNotificationPriority => (ACTION_KINDS.has(kind) ? 'action' : 'normal')

/**
 * The feed's filter buttons, in order. "Needs you" is every 'action' item, whatever its kind, plus the AI budget notices (no
 * separate Usage button: seven filters is already the most a row of buttons should hold).
 */
export const ORG_FEED_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'action', label: 'Needs you' },
  { key: 'layoffs', label: 'Layoffs' },
  { key: 'jobs', label: 'Jobs' },
  { key: 'people', label: 'People' },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'funding', label: 'Funding' },
] as const
export type OrgFeedFilter = (typeof ORG_FEED_FILTERS)[number]['key']

export const isOrgFeedFilter = (k: string | null | undefined): k is OrgFeedFilter => ORG_FEED_FILTERS.some((f) => f.key === k)

const FILTER_KINDS: Record<Exclude<OrgFeedFilter, 'all' | 'action'>, readonly string[]> = {
  layoffs: ['layoff', 'rapid_response', 'industry_layoff'],
  jobs: ['job_waiting', 'job_live', 'jobs_count', 'partner_report'],
  people: ['member_joined', 'partner_joined', 'relocator_intro', 'newcomer_intro', 'invite_setup_finished', 'move_first_confirmed', 'move_employer_answered', 'relocation_network', 'alumni_signup', 'alumni_moved', 'suggested_relocation'],
  campaigns: ['campaign_visit', 'campaign_signup'],
  funding: ['funding'],
}

export function matchesFilter(item: { kind: string; priority: string }, filter: OrgFeedFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'action') return item.priority === 'action' || (AI_BUDGET_KINDS as readonly string[]).includes(item.kind)
  return FILTER_KINDS[filter].includes(item.kind)
}

/** The org-portal page the AI budget notices link to (Admin › Budget and usage, from the cost-cap build). */
export const AI_BUDGET_HREF = '/admin/ai-budget'

/** A short label for the kind, shown before the title. */
export const KIND_LABELS: Record<OrgNotificationKind, string> = {
  layoff: 'Layoff',
  job_waiting: 'Job to review',
  job_live: 'Job live',
  jobs_count: 'Jobs',
  member_joined: 'New sign-up',
  campaign_visit: 'Campaign',
  campaign_signup: 'Campaign',
  partner_joined: 'Partner',
  funding: 'Funding',
  relocator_intro: 'Intro request',
  rapid_response: 'Rapid response',
  industry_layoff: 'Industry layoff',
  newcomer_intro: 'Newcomer',
  invite_setup_finished: 'Setup',
  move_first_confirmed: 'Move',
  move_employer_answered: 'Move',
  relocation_network: 'Relocation',
  alumni_signup: 'Alumni',
  alumni_moved: 'Alumni',
  partner_report: 'Jobs report',
  suggested_relocation: 'Relocation',
  ai_budget_80: 'Usage',
  ai_budget_100: 'Usage',
  ai_downshifted: 'Usage',
  ai_overage_block: 'Usage',
  ai_budget_paused: 'Usage',
}

export const kindLabel = (k: string): string => (isOrgNotificationKind(k) ? KIND_LABELS[k] : 'Update')

/** The item as the bell and the feed get it from the server. */
export interface OrgFeedItem {
  id: string
  kind: string
  title: string
  /** The one-line why. */
  body: string
  /** Full path on this site (the org's portal base already added). */
  href: string
  priority: OrgNotificationPriority
  createdAt: string
  unread: boolean
  sample: boolean
}

/** "Today", "This week" or "Earlier", for the feed's groups. */
export function feedGroup(createdAt: Date, now = new Date()): 'Today' | 'This week' | 'Earlier' {
  const startOfDay = new Date(now)
  startOfDay.setHours(0, 0, 0, 0)
  if (createdAt >= startOfDay) return 'Today'
  if (now.getTime() - createdAt.getTime() < 7 * 86_400_000) return 'This week'
  return 'Earlier'
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(createdAt: Date, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - createdAt.getTime()) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86_400)} d ago`
}

/** How often the bell and the feed ask for new items while the tab is visible. */
export const ORG_FEED_POLL_MS = 50_000
/** At most this many rows a poll returns. */
export const ORG_FEED_POLL_MAX = 20
