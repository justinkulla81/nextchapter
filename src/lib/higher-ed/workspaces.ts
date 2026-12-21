// Higher Ed portal workspaces (spec §4). One typed, data-driven config: the
// rail, the tabs and requireWorkspace() all read this, so a V2 workspace is
// one more entry here, never a code change elsewhere. No 'server-only' —
// the client-side rail renders from it too. It is presentation and routing
// config; authorization happens in requireWorkspace() on the server.

import type { InstitutionOrgType, InstitutionTier, InstitutionUserRole } from '@prisma/client'
import { orgAppPath, type OrgHostKind } from '@/lib/org-hosts'

export type WorkspaceKey =
  | 'candidate'
  | 'alumni'
  | 'development'
  | 'career'
  | 'teaching'
  // The entrepreneurship center (CMU: Swartz Center): alumni starting or running a business. Every office can read it.
  | 'ventures'
  | 'execed'
  // A college's provost and academic affairs office: every major against the job market, the college's state and its peers.
  | 'academic'
  | 'employer'
  // A person at a confirmed ecosystem partner (college, provider, employer, group): only their own partner's page.
  | 'partnerview'
  | 'admin'
  | 'workforce'
  // Workforce customers (boards, economic development orgs, chambers):
  // member companies, participants, layoffs, kept-in-region.
  | 'hub'
  // Their business side (owner, 2026-11-17): bringing employers to the region, and the businesses already here.
  | 'business'
  // A workforce customer's training catalog: universities, third-party training and training offered locally, curated and assigned.
  | 'education'
  // A workforce customer's own running (owner, 2026-11-18): funding with partners and match, grant reporting, public pages, board report.
  | 'wfhub'
  // The organizations it works with, staff side (owner, 2026-11-18). Partners' own people see 'partnerview' ("Your partnership").
  | 'partnerhub'

// What a person holds at one institution. Staff roles come straight from
// InstitutionUser; a VIEWER seat is scoped to one workspace ("VIEWER:alumni");
// MEMBER is an InstitutionMember; EMPLOYER is a seat on an APPROVED
// InstitutionEmployer.
export type AccessToken = InstitutionUserRole | `VIEWER:${string}` | 'MEMBER' | 'EMPLOYER' | `EMPLOYER:${EmployerRole}` | 'PARTNER'

// The part of a member company's view one of its people works in (MemberCompanyContact.roles, owner 2026-11-17).
// EMPLOYER alone is the company's main login and sees all of it.
export const EMPLOYER_ROLES = ['hiring', 'outplacement', 'learning', 'grants', 'workforce', 'colleges'] as const
export type EmployerRole = (typeof EMPLOYER_ROLES)[number]
export const EMPLOYER_ROLE_LABELS: Record<EmployerRole, string> = { hiring: 'Hiring', outplacement: 'Outplacement', learning: 'Learning and development', grants: 'Grants and RFPs', workforce: 'Workforce development partnerships', colleges: 'College partnerships' }
/** Whole-company access, or this role. */
export const employerCan = (tokens: ReadonlySet<AccessToken>, role: EmployerRole) => tokens.has('EMPLOYER') || tokens.has(`EMPLOYER:${role}`)

export type Release = 'V1' | 'V2'

export type WorkspaceTab = {
  key: string
  label: string
  // Which build step delivers the tab; null once it is built.
  comingIn: string | null
  // Narrower than the workspace's own requiredRoles, when set.
  requiredRoles?: AccessToken[]
  // Hidden from alumni when the college switches every one of these portal
  // features off (modules.ts). Staff tabs are never hidden; they say it's off.
  modules?: import('./modules').ModuleKey[]
  // Only for this kind of customer (omitted = both).
  orgKind?: OrgKind
  // Only for these organization types (omitted = every type): the regional program's plan page is an economic development page.
  orgTypes?: InstitutionOrgType[]
  // Its name on a workforce customer's portal, when different.
  workforceLabel?: string
  // Only on demo workspaces (isDemo): screens built on sample data that a real
  // customer should not see until they hold real data.
  demoOnly?: boolean
  // Hidden when the person can open this workspace, which already holds the same screen (a free college's Admin ›
  // Grants, which Development holds on the paid tiers).
  hideWhenWorkspace?: WorkspaceKey
  // A setting of the whole institution: hidden from staff of one school or department (InstitutionUnit).
  institutionOnly?: boolean
  // Hidden on a college sales demo (isDemo): a real screen that is an edge case for a pitch (owner, 2026-11-21: lead with
  // career navigation on live job data; grants, the fund, CRM plumbing and activity logs stay for real colleges).
  pitchHidden?: boolean
  // The section of a long tab list it sits under (a second row of navigation).
  group?: string
  // The screen belongs to another workspace and is shown here too (a workforce customer's Program holds what Exec Ed and the
  // WIOA workspace hold for a college). It shows only to someone who can open that workspace, and keeps that screen's plan lock.
  from?: { workspace: WorkspaceKey; tab: string }
}

export type WorkspaceConfig = {
  key: WorkspaceKey
  label: string
  // A lucide-react icon name, resolved by the rail.
  icon: 'GraduationCap' | 'Users' | 'HandCoins' | 'Compass' | 'Building2' | 'Settings' | 'BookOpen' | 'Presentation' | 'Landmark' | 'MessagesSquare' | 'MapPin' | 'Rocket' | 'TrendingUp'
  release: Release
  requiredRoles: AccessToken[]
  // Path under /i/[slug]; the first tab is the workspace home.
  homePath: string
  // Lowest license tier that includes this workspace (product design,
  // Packaging): Career < Advancement < Institution. Omitted = every tier.
  minTier?: InstitutionTier
  // Shown only when the college has this switched on (enabledFeatures).
  feature?: 'wioa'
  // Which kind of customer has it: colleges, workforce customers, or (omitted) both.
  orgKind?: OrgKind
  // Its name on a workforce customer's portal, when different.
  workforceLabel?: string
  tabs: WorkspaceTab[]
}

/** A tab is for this organization's type. */
export const tabForOrgType = (t: Pick<WorkspaceTab, 'orgTypes'>, orgType: InstitutionOrgType | null | undefined) => !t.orgTypes || (!!orgType && t.orgTypes.includes(orgType))

export const labelFor = (x: { label: string; workforceLabel?: string }, kind: OrgKind) => (kind === 'workforce' && x.workforceLabel ? x.workforceLabel : x.label)

// A college, or a workforce customer (board, economic development org,
// chamber, community org): the Institution's orgType.
export type OrgKind = 'college' | 'workforce'

export const orgKindOf = (t: InstitutionOrgType | null | undefined): OrgKind => (!t || t === 'COLLEGE' ? 'college' : 'workforce')

// The partner activity trail (src/lib/partners/audit.ts) keeps colleges and workforce organizations apart, though both
// are an Institution served from /i/<slug>.
export const auditPortalOf = (t: InstitutionOrgType | null | undefined): 'HIGHER_ED' | 'WORKFORCE' => (orgKindOf(t) === 'workforce' ? 'WORKFORCE' : 'HIGHER_ED')

// The portal's public address (src/lib/org-hosts.ts): its own subdomain
// (workforce. / highered.), or /workforce/<slug> and /highered/<slug> on the
// main host while subdomains are off. Served from /i/<slug> either way.
export const orgHostKindOf = (t: InstitutionOrgType | null | undefined): OrgHostKind => (orgKindOf(t) === 'workforce' ? 'workforce' : 'highered')
export const orgBasePath = (slug: string, t: InstitutionOrgType | null | undefined) => orgAppPath(slug, orgHostKindOf(t))

export const ORG_TYPE_LABELS: Record<InstitutionOrgType, string> = {
  COLLEGE: 'College or university',
  WORKFORCE_BOARD: 'Workforce board',
  ECONOMIC_DEVELOPMENT: 'Economic development',
  CHAMBER: 'Chamber of commerce',
  COMMUNITY_ORG: 'Community organization',
}

// Who can post alumni-only jobs and manage target companies matches
// src/lib/institution/permissions.ts (the capability map is the source of
// truth for the actions; these lists only decide which tabs show).
const POST_JOBS: AccessToken[] = ['INSTITUTION_ADMIN', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'ALUMNI_RELATIONS']
const TARGET_COMPANIES: AccessToken[] = ['INSTITUTION_ADMIN', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS']

// The Workforce Hub's own pages (funding with partners and match, partners by type, feed) keep the roles they were built for.
const WFHUB_OWN: AccessToken[] = ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'VIEWER:wfhub']

export const WORKSPACES: WorkspaceConfig[] = [
  {
    key: 'candidate',
    label: 'Candidate',
    // What a participant sees, for a workforce customer.
    workforceLabel: 'Participant view',
    icon: 'GraduationCap',
    release: 'V1',
    requiredRoles: ['MEMBER'],
    homePath: 'candidate',
    tabs: [
      { key: 'home', label: 'Home', comingIn: null },
      // A workforce participant's own NextChapter account lists the organization under Network › Groups.
      { key: 'groups', label: 'Groups', comingIn: null, orgKind: 'workforce' },
      { key: 'jobs', label: 'Jobs & projects', comingIn: null, modules: ['alumniJobs', 'projects'], orgKind: 'college' },
      // Internships live only in the college portal, never on the member job board.
      { key: 'internships', label: 'Internships', comingIn: null, modules: ['internships'], orgKind: 'college' },
      { key: 'network', label: 'People', comingIn: null, orgKind: 'college' },
      { key: 'mentors', label: 'Mentoring', comingIn: null, modules: ['mentors', 'mentoringCohorts'], orgKind: 'college' },
      { key: 'programs', label: 'Learn', comingIn: null, modules: ['programs', 'courseAuditing'] },
      { key: 'giveback', label: 'Give back', comingIn: null, modules: ['volunteer', 'giveBack', 'askAlumni'], orgKind: 'college' },
      { key: 'coaching', label: 'Coaching', comingIn: null },
      { key: 'privacy', label: 'Privacy', comingIn: null },
      // A workforce demo's featured participant (Chris) shows his own search, page by page (owner, 2026-12-07;
      // src/components/higher-ed/screens-demo-chris.tsx). Demo only: a real participant's search lives in their own account.
      { key: 'strategy', label: 'Search strategy', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'week', label: 'Your week', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'jobsforyou', label: 'Jobs for you', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'agent', label: 'Search agent', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'people', label: 'People', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'benefits', label: 'From your communities', comingIn: null, demoOnly: true, orgKind: 'workforce' },
      { key: 'wioa', label: 'Training funds (WIOA)', comingIn: null, demoOnly: true, orgKind: 'workforce' },
    ],
  },
  {
    key: 'alumni',
    label: 'Alumni Relations',
    icon: 'Users',
    release: 'V1',
    requiredRoles: ['ALUMNI_RELATIONS', 'INSTITUTION_ADMIN', 'VIEWER:alumni'],
    homePath: 'alumni',
    orgKind: 'college',
    tabs: [
      { key: 'home', label: 'Home', comingIn: null },
      { key: 'members', label: 'Members', comingIn: null },
      { key: 'jobs', label: 'Alumni jobs', comingIn: null, requiredRoles: POST_JOBS, hideWhenWorkspace: 'career' },
      { key: 'region', label: 'Local market', comingIn: null },
      { key: 'outreach', label: 'Outreach', comingIn: null },
      { key: 'mentors', label: 'Mentoring', comingIn: null },
      { key: 'events', label: 'Events', comingIn: null },
      { key: 'community', label: 'Groups, news & posts', comingIn: null },
      { key: 'volunteers', label: 'Volunteers', comingIn: null },
      { key: 'connect', label: 'Circles, fairs & class notes', comingIn: null },
      { key: 'engagement', label: 'Engagement', comingIn: null },
      { key: 'data', label: 'Alumni data', comingIn: null },
      // Layoffs come last: the workspace starts with what is going well (src/lib/higher-ed/workspaces.ts, owner rule 2026-10-27).
      { key: 'layoffs', label: 'Layoff alerts', comingIn: null },
    ],
  },
  {
    key: 'development',
    label: 'Development',
    icon: 'HandCoins',
    release: 'V1',
    requiredRoles: ['DEVELOPMENT', 'INSTITUTION_ADMIN', 'VIEWER:development'],
    homePath: 'development',
    minTier: 'ADVANCEMENT',
    orgKind: 'college',
    tabs: [
      { key: 'home', label: 'ROI dashboard', comingIn: null },
      { key: 'transition', label: 'In transition', comingIn: null },
      { key: 'signals', label: 'Signals', comingIn: null },
      // The university's one fund and its whole-roster data exchange stay with the whole institution.
      { key: 'fund', label: 'Resilience Fund', comingIn: null, institutionOnly: true, pitchHidden: true },
      { key: 'grants', label: 'Grants and RFPs', comingIn: null, pitchHidden: true },
      { key: 'crm', label: 'CRM exchange', comingIn: null, institutionOnly: true, pitchHidden: true },
    ],
  },
  {
    key: 'career',
    label: 'Career Services',
    icon: 'Compass',
    release: 'V1',
    // Coaches (a college's own) share the counselors' view of assigned members.
    requiredRoles: ['CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'COACH', 'INSTITUTION_ADMIN', 'VIEWER:career'],
    homePath: 'career',
    orgKind: 'college',
    tabs: [
      { key: 'home', label: 'Caseload', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'COACH', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'coaching', label: 'Coaching', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'COACH', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'jobs', label: 'Alumni jobs', comingIn: null, requiredRoles: POST_JOBS },
      { key: 'companies', label: 'Target companies', comingIn: null, requiredRoles: TARGET_COMPANIES },
      { key: 'recruiting', label: 'Recruiting & internships', comingIn: null, requiredRoles: TARGET_COMPANIES },
      { key: 'outcomes', label: 'Outcomes', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'nen', label: 'AI skills challenge', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'bridge', label: 'Skills bridge', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'INSTITUTION_ADMIN', 'VIEWER:career'], hideWhenWorkspace: 'execed' },
      { key: 'checkins', label: 'Check-ins', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'students', label: 'Student tools', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'internships', label: 'Internships', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'COACH', 'INSTITUTION_ADMIN', 'VIEWER:career'] },
      { key: 'circles', label: 'Circles & career fairs', comingIn: null, requiredRoles: ['CAREER_SERVICES', 'COACH', 'INSTITUTION_ADMIN', 'VIEWER:career'], hideWhenWorkspace: 'alumni' },
      { key: 'region', label: 'Local market', comingIn: null, hideWhenWorkspace: 'alumni' },
      { key: 'employers', label: 'Employers', comingIn: null },
    ],
  },
  {
    key: 'ventures',
    label: 'Entrepreneurship',
    icon: 'Rocket',
    release: 'V1',
    // The center's own staff act on it; the other offices and faculty read the same list (one view of an alum's venture for every office).
    requiredRoles: ['ENTREPRENEURSHIP', 'INSTITUTION_ADMIN', 'ALUMNI_RELATIONS', 'DEVELOPMENT', 'CAREER_SERVICES', 'EXEC_ED', 'FACULTY', 'VIEWER:ventures'],
    homePath: 'ventures',
    minTier: 'INSTITUTION',
    orgKind: 'college',
    tabs: [{ key: 'home', label: 'Founders', comingIn: null }],
  },
  {
    key: 'teaching',
    label: 'Teaching',
    icon: 'Presentation',
    release: 'V1',
    requiredRoles: ['FACULTY', 'EXEC_ED', 'INSTITUTION_ADMIN', 'VIEWER:teaching'],
    homePath: 'teaching',
    minTier: 'INSTITUTION',
    orgKind: 'college',
    tabs: [
      { key: 'home', label: 'Courses', comingIn: null },
      { key: 'faculty', label: 'Faculty', comingIn: null },
      { key: 'capstones', label: 'Employer capstones', comingIn: null },
      { key: 'auditors', label: 'Alumni auditors', comingIn: null, pitchHidden: true },
      { key: 'groups', label: 'Industry groups', comingIn: null, pitchHidden: true },
    ],
  },
  {
    key: 'execed',
    label: 'Exec Ed',
    icon: 'BookOpen',
    release: 'V1',
    requiredRoles: ['EXEC_ED', 'FACULTY', 'INSTITUTION_ADMIN', 'VIEWER:execed'],
    homePath: 'execed',
    minTier: 'INSTITUTION',
    tabs: [
      { key: 'home', label: 'Programs', comingIn: null },
      { key: 'enrollments', label: 'Enrollments', comingIn: null },
      { key: 'clients', label: 'Corporate clients', comingIn: null },
      { key: 'bridge', label: 'Skills bridge', comingIn: null },
    ],
  },
  {
    // Academic affairs (owner, 2026-11-18): every major the college awards against the job market, nationally and in its own
    // state, beside similar colleges. Institution tier only.
    key: 'academic',
    label: 'Academic Affairs',
    icon: 'TrendingUp',
    release: 'V1',
    requiredRoles: ['ACADEMIC_AFFAIRS', 'INSTITUTION_ADMIN', 'VIEWER:academic'],
    homePath: 'academic',
    minTier: 'INSTITUTION',
    orgKind: 'college',
    // Insights first: what the college cannot see from its own records (owner, 2026-11-18). Its own federal figures follow as reference.
    tabs: [
      { key: 'home', label: 'Alumni at risk', comingIn: null, group: 'Insights' },
      { key: 'skills', label: 'Skills gaps', comingIn: null, group: 'Insights' },
      { key: 'employers', label: 'Employers hiring nearby', comingIn: null, group: 'Insights' },
      { key: 'retraining', label: 'Retraining demand', comingIn: null, group: 'Insights' },
      { key: 'programs', label: 'Programs vs. market', comingIn: null, group: 'Reference' },
      { key: 'state', label: 'Your state', comingIn: null, group: 'Reference' },
      { key: 'peers', label: 'Peers', comingIn: null, group: 'Reference' },
    ],
  },
  {
    key: 'employer',
    label: 'Employer',
    // A workforce org's member company: its layoffs, its people, its hiring.
    workforceLabel: 'Employer view',
    icon: 'Building2',
    release: 'V1',
    // A member company's people each see their part (hiring or outplacement); its main login sees all of it.
    requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring', 'EMPLOYER:outplacement', 'EMPLOYER:learning', 'EMPLOYER:grants', 'EMPLOYER:workforce', 'EMPLOYER:colleges'],
    homePath: 'employer',
    tabs: [
      { key: 'overview', label: 'Overview', comingIn: null, orgKind: 'workforce' },
      { key: 'home', label: 'Shared Dossiers', workforceLabel: 'Hiring', comingIn: null, requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      { key: 'page', label: 'Employer page and roles', workforceLabel: 'Jobs you post', comingIn: null, requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      // The light applicant tracker (Hiring plan and up) and the company's plan (src/lib/employer/hiring-plans.ts, owner 2026-12-21).
      { key: 'applicants', label: 'Applicants', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      // Hiring and Hiring Pro tools (src/lib/employer/pro-tools-server.ts); each tab shows what it is and the plan that has it when locked.
      { key: 'talent', label: 'Talent search', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      { key: 'careers', label: 'Careers page', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      { key: 'market', label: 'Pay and new hires', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      { key: 'team', label: 'Colleagues and sites', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      { key: 'plan', label: 'Your plan', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:hiring'] },
      // Layoff support comes last: the workspace starts with hiring and jobs.
      { key: 'support', label: 'Layoff support', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:outplacement'] },
      // L&D: ask the organization for training, against what local jobs ask for.
      { key: 'training', label: 'Training', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:learning'] },
      // Grants and RFPs: the organization's applications that name the company, and support it offers.
      { key: 'grants', label: 'Grants and RFPs', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:grants'] },
      // Workforce development: apprenticeships, on-the-job training, work experience, job-center hiring events, sector partnerships.
      { key: 'workforce', label: 'Workforce partnerships', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:workforce'] },
      // Higher ed: internships, student projects, advisory boards, curriculum review, speakers, with colleges near the region.
      { key: 'colleges', label: 'College partnerships', comingIn: null, orgKind: 'workforce', requiredRoles: ['EMPLOYER', 'EMPLOYER:colleges'] },
    ],
  },
  {
    key: 'wfhub',
    label: 'Workforce Hub',
    icon: 'HandCoins',
    release: 'V1',
    // CAREER_SERVICES, EMPLOYER_RELATIONS and VIEWER:hub opened the funding and partner pages when they were Talent Hub tabs (moved
    // here 2026-11-18); the Workforce Hub's own pages stay with the roles they had.
    requiredRoles: ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'VIEWER:wfhub', 'VIEWER:hub'],
    homePath: 'workforce-hub',
    orgKind: 'workforce',
    tabs: [
      // Home is the operator's dashboard (owner, 2026-11-18): what needs doing, layoffs, funding and trainings in progress, news.
      { key: 'home', label: 'Home', comingIn: null, group: 'Home' },
      // "Grants and funding" replaces the empty Funding page (owner, 2026-11-18): the page with the grants on it comes first.
      { key: 'opportunities', label: 'Grants and funding', comingIn: null, demoOnly: true, group: 'Funding' },
      // Moved from Talent Hub (owner, 2026-11-18): funding serves every hub, not only Talent Hub.
      { key: 'applications', label: 'Applications', comingIn: null, group: 'Funding' },
      { key: 'grantlist', label: 'Grants to apply for', comingIn: null, group: 'Funding' },
      { key: 'grants', label: 'Grant reporting', comingIn: null, demoOnly: true, group: 'Funding' },
      // Public pages (owner, 2026-11-18): the organization's public presence, its page and its branding, from Talent Hub and Admin.
      // The Admin pages keep their roles and locks through `from` (admins only; the public page and board report are paid features).
      { key: 'public', label: 'Public pages and previews', comingIn: null, group: 'Public pages' },
      { key: 'publicpage', label: 'Public page', comingIn: null, group: 'Public pages', from: { workspace: 'admin', tab: 'publicpage' } },
      { key: 'branding', label: 'Branding', comingIn: null, group: 'Public pages', from: { workspace: 'admin', tab: 'branding' } },
      // One Reports place (owner, 2026-12-21): board summary, state grant, campaign, market tracker and employer reports (screens-reports.tsx).
      { key: 'board', label: 'Reports', comingIn: null, group: 'Reports', from: { workspace: 'admin', tab: 'board' } },

      // Admins only (through `from`): WARN notices for the region as a download and as webhooks.
      { key: 'layoffdata', label: 'Layoff data feed', comingIn: null, group: 'Layoff data', from: { workspace: 'admin', tab: 'layoffdata' } },
      // The regional program's packages (owner, 2026-12-21): what was asked for, what is included, what Complete adds (src/lib/regions/plan-items.ts).
      // Listed last so Grants and funding stays second; it sits under Home in the rail.
      { key: 'plan', label: 'Your plan', comingIn: null, group: 'Home', orgTypes: ['ECONOMIC_DEVELOPMENT'] },
    ],
  },
  {
    // A workforce customer's own work: the companies it serves, the people
    // it's helping, layoffs in its region, and how many it kept local.
    key: 'hub',
    label: 'Talent Hub',
    icon: 'MapPin',
    release: 'V1',
    requiredRoles: ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'VIEWER:hub'],
    homePath: 'hub',
    orgKind: 'workforce',
    tabs: [
      { key: 'home', label: 'Home', comingIn: null, group: 'Home' },
      // Everything that happened for the organization, live: layoffs, jobs to review, sign-ups, campaigns, funding (src/lib/notifications/org-notifications.ts).
      { key: 'happening', label: "What's happening", comingIn: null, group: 'Home' },
      // The first thing a new organization does: link the organizations it knows, each link an invitation to claim a free page.
      // Everyone the organization helps, by track, with the benefits matched to each person (src/lib/workforce/people-crm.ts).
      { key: 'participants', label: 'People', comingIn: null, group: 'People' },
      // Groups of people defined by a rule (industry, experience, function, time out of work), with anonymous counts and updates they see in Learn.
      { key: 'cohorts', label: 'Cohorts', comingIn: null, group: 'People' },
      // People moving to the region that partners and member employers flag; the organization matches and introduces them (owner, 2026-12-21).
      // Invite groups to the noexperienceneeded.ai challenge; completion, scores, learning gains, jobs and the DOL AI Literacy mapping.
      { key: 'nen', label: 'AI skills challenge', comingIn: null, group: 'People' },
      { key: 'relocators', label: 'Relocators', comingIn: null, group: 'People' },
      { key: 'pipeline', label: 'Pipeline', comingIn: null, demoOnly: true, group: 'People' },
      { key: 'attract', label: 'Attract', comingIn: null, demoOnly: true, group: 'People' },
      // The welcome page for people moving to the region (owner, 2026-12-21): incentives and resources by level, and intro requests.
      { key: 'newcomers', label: 'Newcomer welcome', comingIn: null, group: 'People' },
      { key: 'benefits', label: 'Benefits', comingIn: null, demoOnly: true, group: 'People' },
      { key: 'wioa', label: 'WIOA participants', comingIn: null, group: 'People', from: { workspace: 'workforce', tab: 'home' } },
      // WIOA intake before the first meeting, and a coach's view of a shared search (owner, 2026-12-07; demo screens).
      { key: 'intake', label: 'WIOA intake', comingIn: null, group: 'People', demoOnly: true, from: { workspace: 'workforce', tab: 'intake' } },
      { key: 'coach', label: 'Coach view', comingIn: null, group: 'People', demoOnly: true },
      { key: 'companies', label: 'Member companies', comingIn: null, group: 'Employers' },
      // Each member company's hiring plan, the member rate, sponsorships and the public member directory (owner, 2026-12-21).
      { key: 'plans', label: 'Employer plans', comingIn: null, group: 'Employers' },
      // The quarterly member value report each member employer gets in its employer email: who got it and the totals (owner, 2026-12-22).
      { key: 'membervalue', label: 'Member value report', comingIn: null, group: 'Employers' },
      { key: 'clients', label: 'Corporate clients', comingIn: null, group: 'Employers', from: { workspace: 'execed', tab: 'clients' } },
      { key: 'upskill', label: 'Upskilling', comingIn: null, demoOnly: true, group: 'Employers' },
      { key: 'skills', label: 'Future skills', comingIn: null, demoOnly: true, group: 'Employers' },
      { key: 'rapid', label: 'Rapid response', comingIn: null, demoOnly: true, group: 'Employers' },
      { key: 'responses', label: 'Rapid response', comingIn: null, group: 'Employers', from: { workspace: 'workforce', tab: 'rapid' } },
      // Layoff seats come after the rapid-response plan.
      { key: 'layoffs', label: 'Layoff seats', comingIn: null, group: 'Employers' },
      { key: 'regionjobs', label: 'Jobs in your region', comingIn: null, group: 'Jobs' },
      { key: 'groupjobs', label: 'Jobs for your group', comingIn: null, group: 'Jobs' },
      { key: 'employerjobs', label: 'Employer jobs', comingIn: null, group: 'Jobs' },
      // The region board's owner tools (owner, 2026-12-21; src/lib/regions/board-owner.ts): which employers the board shows and the jobs
      // it pins, what the jobs posted through it did (views, applications, filled), and the monthly newsletter block with social drafts.
      { key: 'boardcuration', label: 'Board curation', comingIn: null, group: 'Jobs' },
      { key: 'boardresults', label: 'Board results', comingIn: null, group: 'Jobs' },
      { key: 'boardnews', label: 'Newsletter and posts', comingIn: null, group: 'Jobs' },
      { key: 'region', label: 'Local market', comingIn: null, group: 'Market' },
      // Open and new white-collar jobs by month for the organization's region board, with top employers, role families and a county map.
      { key: 'hiring', label: 'Hiring trends', comingIn: null, group: 'Market' },
      { key: 'jobs', label: 'Jobs and skills', comingIn: null, demoOnly: true, group: 'Market' },
      { key: 'skillsgap', label: 'Skills gaps', comingIn: null, group: 'Market' },
      { key: 'talent', label: 'Talent snapshot', comingIn: null, group: 'Market' },
      // The metro against metros like it, with who controls each figure, peer alerts and related grants (owner, 2026-12-10).
      { key: 'compare', label: 'Compare with peers', comingIn: null, group: 'Market' },
      // Layoffs nationwide in the industries the organization tracks, the region's jobs they fit, and a kit per layoff (owner, 2026-12-21).
      { key: 'industries', label: 'Industry layoffs', comingIn: null, group: 'Market' },
      // How much of the region's white-collar work AI already touches, AI-skill openings and pay (owner, 2026-12-21).
      { key: 'aiwork', label: 'AI and your workforce', comingIn: null, group: 'Market' },
      { key: 'report', label: 'Outcomes report', comingIn: null, group: 'Reports' },
      { key: 'local', label: 'Kept in region', comingIn: null, group: 'Reports' },
    ],
  },
  {
    // A workforce customer's business side (owner, 2026-11-17), next to Talent Hub: companies that could move or expand here,
    // a pitch built from the region's own data, and the employers and small businesses already here.
    key: 'business',
    label: 'Business Hub',
    icon: 'Building2',
    release: 'V1',
    requiredRoles: ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'EMPLOYER_RELATIONS', 'VIEWER:business'],
    homePath: 'business',
    orgKind: 'workforce',
    tabs: [
      { key: 'home', label: 'Overview', comingIn: null },
      { key: 'leads', label: 'Expansion leads', comingIn: null },
      { key: 'pitch', label: 'Pitch builder', comingIn: null },
      { key: 'incentives', label: 'Incentives and costs', comingIn: null },
      { key: 'employers', label: 'Big employers', comingIn: null },
      { key: 'small', label: 'Startups and small business', comingIn: null },
    ],
  },
  {
    // The organizations the region works with (owner, 2026-11-18), shared by every hub: who you work with, who asked to join, what
    // each partner sees, and the feed partners share. Staff only; what a partner organization's own people see is "Your partnership".
    key: 'partnerhub',
    label: 'Partner Hub',
    icon: 'Users',
    release: 'V1',
    requiredRoles: ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'VIEWER:hub', 'VIEWER:wfhub', 'VIEWER:partnerhub'],
    homePath: 'partner-hub',
    orgKind: 'workforce',
    tabs: [
      { key: 'partners', label: 'Partners', comingIn: null, requiredRoles: WFHUB_OWN },
      // Groups of partners (a council, a funders table) with members and updates; partners read them under Your partnership.
      { key: 'groups', label: 'Groups', comingIn: null, requiredRoles: WFHUB_OWN },
      // Referrals to partners: a need handed to a partner, who answers in Your partnership. About a need, never a named person.
      { key: 'referrals', label: 'Referrals', comingIn: null, requiredRoles: WFHUB_OWN },
      { key: 'network', label: 'Your network', comingIn: null },
      { key: 'ecosystem', label: 'Ecosystem', comingIn: null },
      { key: 'views', label: 'Partner views', comingIn: null },
      { key: 'system', label: 'Board and job centers', comingIn: null, demoOnly: true },
      { key: 'related', label: 'Related organizations', comingIn: null, from: { workspace: 'admin', tab: 'related' } },
      { key: 'feed', label: 'Feed', comingIn: null, requiredRoles: WFHUB_OWN },
    ],
  },
  {
    // The region's training (owner, 2026-11-18): universities, third-party providers and what Louisville offers itself (including
    // courses NextChapter builds for it), curated here and assigned to people by industry, experience and function.
    key: 'education',
    label: 'Education Hub',
    icon: 'GraduationCap',
    release: 'V1',
    // EMPLOYER_RELATIONS and VIEWER:hub opened the training partners when they were Talent Hub tabs (moved here 2026-11-18).
    requiredRoles: ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'VIEWER:education', 'VIEWER:hub'],
    homePath: 'education',
    orgKind: 'workforce',
    tabs: [
      { key: 'catalog', label: 'Catalog', comingIn: null },
      { key: 'assign', label: 'Assign', comingIn: null },
      { key: 'gaps', label: 'Gaps and coverage', comingIn: null },
      // The training partners (owner, 2026-11-18, moved from Talent Hub > Partners): colleges and providers, their programs and who is enrolled.
      { key: 'learning', label: 'Colleges and partners', comingIn: null, demoOnly: true },
      { key: 'programs', label: 'Programs', comingIn: null, from: { workspace: 'execed', tab: 'home' } },
      { key: 'enrollments', label: 'Enrollments', comingIn: null, from: { workspace: 'execed', tab: 'enrollments' } },
      { key: 'etpl', label: 'Eligible training list', comingIn: null, from: { workspace: 'workforce', tab: 'etpl' } },
    ],
  },
  {
    key: 'admin',
    label: 'Admin',
    icon: 'Settings',
    release: 'V1',
    requiredRoles: ['INSTITUTION_ADMIN'],
    homePath: 'admin',
    tabs: [
      { key: 'home', label: 'Overview', comingIn: null },
      { key: 'services', label: 'Services', comingIn: null, institutionOnly: true },
      { key: 'users', label: 'Staff', comingIn: null },
      { key: 'activity', label: 'Activity', comingIn: null, institutionOnly: true, pitchHidden: true },
      { key: 'branding', label: 'Branding', comingIn: null, orgKind: 'college', institutionOnly: true },
      { key: 'grants', label: 'Grants', comingIn: null, orgKind: 'college', hideWhenWorkspace: 'development' },
      { key: 'related', label: 'Related organizations', comingIn: null, orgKind: 'college', institutionOnly: true },
      { key: 'connections', label: 'Connected organizations', comingIn: null, institutionOnly: true, pitchHidden: true },
      { key: 'publicpage', label: 'Public page', comingIn: null, orgKind: 'college', institutionOnly: true },
      { key: 'units', label: 'Schools and departments', comingIn: null, orgKind: 'college', institutionOnly: true },
      { key: 'roster', label: 'Roster', comingIn: null },
      { key: 'impact', label: 'Impact by office', comingIn: null, orgKind: 'college' },
      { key: 'board', label: 'Board report', comingIn: null, orgKind: 'college', institutionOnly: true },
      { key: 'privacy', label: 'Privacy requests', comingIn: null, institutionOnly: true },
      // Everything the organization owns as CSV, in one place (src/components/higher-ed/screens-exports.tsx).
      { key: 'exports', label: 'Export your data', comingIn: null, institutionOnly: true },
      // This month's AI use and the admin's choice past the included budget (src/components/higher-ed/screens-ai-budget.tsx).
      { key: 'ai-budget', label: 'Budget and usage', comingIn: null, institutionOnly: true },
      // WARN notices for the organization's region: CSV/JSON download and webhooks (src/lib/warn/region-export.ts, webhooks.ts).
      { key: 'layoffdata', label: 'Layoff data feed', comingIn: null, orgKind: 'college', institutionOnly: true },
    ],
  },
  {
    // The local workforce board's view of WIOA-funded training (spec §13):
    // participants, completions and placements. Read-only for the board's
    // staff; shows how to switch it on until Admin turns WIOA on.
    key: 'workforce',
    label: 'Workforce board',
    icon: 'Landmark',
    release: 'V1',
    requiredRoles: ['WORKFORCE_PARTNER', 'INSTITUTION_ADMIN', 'EXEC_ED'],
    homePath: 'workforce',
    minTier: 'INSTITUTION',
    feature: 'wioa',
    tabs: [
      { key: 'home', label: 'WIOA participants', comingIn: null },
      { key: 'rapid', label: 'Rapid response', comingIn: null },
      { key: 'etpl', label: 'Eligible-provider listing', comingIn: null },
      { key: 'intake', label: 'WIOA intake', comingIn: null, demoOnly: true },
    ],
  },
  {
    // A person at a confirmed ecosystem partner (a college, training provider, employer or community group the organization
    // confirmed in Partners > Ecosystem). Its own key, not 'partner': /i/<slug>/partner/<token> is the public claim page. They see their own partner's page and what the organization shared with it, nothing else.
    key: 'partnerview',
    label: 'Partner',
    // What someone at a partner organization sees (owner, 2026-11-18: renamed so "Partner Hub" names the staff section).
    workforceLabel: 'Your partnership',
    icon: 'Landmark',
    release: 'V1',
    requiredRoles: ['PARTNER'],
    homePath: 'partnerview',
    orgKind: 'workforce',
    tabs: [
      { key: 'overview', label: 'Your partnership', comingIn: null },
      { key: 'shared', label: 'Shared with you', comingIn: null },
      { key: 'groups', label: 'Groups', comingIn: null },
      { key: 'referrals', label: 'Referrals', comingIn: null },
      { key: 'feed', label: 'Feed', comingIn: null },
    ],
  },
]

export const V1_WORKSPACE_KEYS = WORKSPACES.filter((w) => w.release === 'V1').map((w) => w.key)

export function getWorkspace(key: string): WorkspaceConfig | undefined {
  return WORKSPACES.find((w) => w.key === key)
}

// The workspace a web address names. The address is the workspace's homePath, which is not always its key (the Workforce Hub is
// key 'wfhub', address 'workforce-hub'; the Partner Hub is 'partnerhub', 'partner-hub'): both open it, so a link from the rail never 404s.
export function getWorkspaceByPath(segment: string): WorkspaceConfig | undefined {
  return WORKSPACES.find((w) => w.homePath === segment) ?? getWorkspace(segment)
}

function holdsAny(tokens: ReadonlySet<AccessToken>, required: AccessToken[]): boolean {
  return required.some((r) => tokens.has(r))
}

const TIER_RANK: Record<InstitutionTier, number> = { CAREER: 0, ADVANCEMENT: 1, INSTITUTION: 2 }

export function tierIncludes(tier: InstitutionTier, ws: WorkspaceConfig): boolean {
  return !ws.minTier || TIER_RANK[tier] >= TIER_RANK[ws.minTier]
}

export const TIER_LABELS: Record<InstitutionTier, string> = { CAREER: 'Career', ADVANCEMENT: 'Advancement', INSTITUTION: 'Institution' }

export type WorkspaceFeatures = { wioa?: boolean }

/** The feature switches in an institution's enabledFeatures JSON that gate workspaces. */
// Each college names its offices its own way ("University Advancement", "Career & Professional Development", "Swartz Center"). Admin ›
// Branding saves them in enabledFeatures.officeNames, keyed by workspace; a blank name keeps ours. Tabs keep their own names.
export const RENAMABLE_OFFICES = ['alumni', 'development', 'career', 'ventures', 'teaching', 'execed', 'academic', 'workforce'] as const
export const OFFICE_NAME_MAX = 60
export function officeNamesOf(enabledFeatures: unknown): Record<string, string> {
  const raw = (enabledFeatures as { officeNames?: unknown } | null)?.officeNames
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const k of RENAMABLE_OFFICES) {
    const v = (raw as Record<string, unknown>)[k]
    if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, OFFICE_NAME_MAX)
  }
  return out
}
/** A workspace's name as this college calls it. */
export const officeLabel = (w: { key: string; label: string; workforceLabel?: string }, kind: OrgKind, names: Record<string, string>) => names[w.key] ?? labelFor(w, kind)

export function workspaceFeaturesOf(enabledFeatures: unknown): WorkspaceFeatures {
  return { wioa: (enabledFeatures as { wioa?: boolean } | null)?.wioa === true }
}

const featureOn = (w: WorkspaceConfig, features: WorkspaceFeatures) => !w.feature || features[w.feature] === true
const kindOn = (w: WorkspaceConfig, kind: OrgKind) => !w.orgKind || w.orgKind === kind

// The V1 workspaces these tokens open on this license tier, in rail order.
// No tier = ignore tiers (tests, config checks). Feature-gated workspaces
// (the Workforce board) need the college to have switched them on.
// "Your partnership" is what a partner organization's own people see. Staff never get it in their rail (it was an empty page in every
// demo's "Everything" view): it opens only for someone who holds the partner role and no staff role. "Preview as: Partner" still shows it.
const partnerViewOnly = (w: WorkspaceConfig, tokens: ReadonlySet<AccessToken>) => w.key !== 'partnerview' || !tokens.has('INSTITUTION_ADMIN')

export function workspacesFor(tokens: ReadonlySet<AccessToken>, tier?: InstitutionTier, features: WorkspaceFeatures = {}, kind: OrgKind = 'college'): WorkspaceKey[] {
  return WORKSPACES.filter((w) => w.release === 'V1' && kindOn(w, kind) && featureOn(w, features) && holdsAny(tokens, w.requiredRoles) && partnerViewOnly(w, tokens) && (!tier || tierIncludes(tier, w))).map(
    (w) => w.key,
  )
}

// Workspaces a role would open but the license tier doesn't include: shown
// locked to admins, with the tier that adds them.
export function lockedWorkspacesFor(tokens: ReadonlySet<AccessToken>, tier: InstitutionTier, features: WorkspaceFeatures = {}, kind: OrgKind = 'college'): WorkspaceConfig[] {
  return WORKSPACES.filter((w) => w.release === 'V1' && kindOn(w, kind) && featureOn(w, features) && holdsAny(tokens, w.requiredRoles) && !tierIncludes(tier, w))
}

// True when the ONLY thing opening this workspace is a VIEWER seat.
export function isReadOnlyIn(tokens: ReadonlySet<AccessToken>, key: WorkspaceKey): boolean {
  const ws = getWorkspace(key)
  if (!ws) return true
  const full = ws.requiredRoles.filter((r) => !r.startsWith('VIEWER:'))
  return !holdsAny(tokens, full) && tokens.has(`VIEWER:${key}`)
}

// `modules` (the college's portal features) hides a tab whose features are
// all switched off; omitted = don't filter on features.
export function tabsFor(tokens: ReadonlySet<AccessToken>, key: WorkspaceKey, modules?: Partial<Record<import('./modules').ModuleKey, boolean>>, kind: OrgKind = 'college'): WorkspaceTab[] {
  const ws = getWorkspace(key)
  if (!ws) return []
  return ws.tabs.filter(
    (t) => (!t.orgKind || t.orgKind === kind) && (!t.requiredRoles || holdsAny(tokens, t.requiredRoles)) && (!modules || !t.modules || t.modules.some((m) => modules[m] !== false)),
  )
}

// Every token, for an nc_admin on a demo tenant (or in "View as").
export const ALL_TOKENS: ReadonlySet<AccessToken> = new Set<AccessToken>([
  'INSTITUTION_ADMIN',
  'ALUMNI_RELATIONS',
  'DEVELOPMENT',
  'CAREER_SERVICES',
  'EMPLOYER_RELATIONS',
  'COACH',
  'FACULTY',
  'EXEC_ED',
  'WORKFORCE_PARTNER',
  'MEMBER',
  'EMPLOYER',
  'PARTNER',
])

// Demo-only "Preview as" personas: an nc_admin on a demo tenant can narrow
// what they see to exactly one seeded role, to check the rail per role
// without separate logins.
export const DEMO_PERSONAS = [
  { key: 'all', label: 'Everything (nc_admin)', tokens: [...ALL_TOKENS] },
  { key: 'INSTITUTION_ADMIN', label: 'Institution admin', tokens: ['INSTITUTION_ADMIN'] },
  { key: 'ALUMNI_RELATIONS', label: 'Alumni Relations', tokens: ['ALUMNI_RELATIONS'] },
  { key: 'DEVELOPMENT', label: 'Development', tokens: ['DEVELOPMENT'] },
  { key: 'CAREER_SERVICES', label: 'Career Services', tokens: ['CAREER_SERVICES'] },
  { key: 'EMPLOYER_RELATIONS', label: 'Employer Relations', tokens: ['EMPLOYER_RELATIONS'] },
  { key: 'COACH', label: 'Coach', tokens: ['COACH'] },
  { key: 'FACULTY', label: 'Faculty', tokens: ['FACULTY'] },
  { key: 'EXEC_ED', label: 'Exec Ed staff', tokens: ['EXEC_ED'] },
  { key: 'WORKFORCE_PARTNER', label: 'Workforce board', tokens: ['WORKFORCE_PARTNER'] },
  { key: 'MEMBER', label: 'Alum (candidate)', tokens: ['MEMBER'] },
  { key: 'EMPLOYER', label: 'Employer', tokens: ['EMPLOYER'] },
  // Workforce only: one person at a member company, by the part of its view they work in.
  { key: 'EMPLOYER:hiring', label: 'Employer: hiring', tokens: ['EMPLOYER:hiring'] },
  { key: 'EMPLOYER:outplacement', label: 'Employer: outplacement', tokens: ['EMPLOYER:outplacement'] },
  { key: 'EMPLOYER:learning', label: 'Employer: learning and development', tokens: ['EMPLOYER:learning'] },
  { key: 'EMPLOYER:grants', label: 'Employer: grants and RFPs', tokens: ['EMPLOYER:grants'] },
  { key: 'EMPLOYER:workforce', label: 'Employer: workforce development partnerships', tokens: ['EMPLOYER:workforce'] },
  { key: 'EMPLOYER:colleges', label: 'Employer: college partnerships', tokens: ['EMPLOYER:colleges'] },
  // Workforce only: a person at a confirmed ecosystem partner (a college, provider or group).
  { key: 'PARTNER', label: 'Partner', tokens: ['PARTNER'] },
] as const satisfies readonly { key: string; label: string; tokens: readonly AccessToken[] }[]

export type DemoPersonaKey = (typeof DEMO_PERSONAS)[number]['key']

// A workforce organization's staff roles, by the offices it has (services.ts: program team, business services,
// career center). Faculty, Exec Ed, Alumni Relations, Development and Coach are college roles: a workforce org's
// programs, enrollments and corporate clients are Talent Hub tabs, not an Exec Ed office.
export const WORKFORCE_STAFF_ROLES = ['INSTITUTION_ADMIN', 'WORKFORCE_PARTNER', 'EMPLOYER_RELATIONS', 'CAREER_SERVICES', 'VIEWER'] as const satisfies readonly InstitutionUserRole[]
const WORKFORCE_ROLE_LABELS: Partial<Record<InstitutionUserRole, string>> = {
  INSTITUTION_ADMIN: 'Director (admin)',
  WORKFORCE_PARTNER: 'Program team',
  EMPLOYER_RELATIONS: 'Business services',
  CAREER_SERVICES: 'Career center',
}
export const staffRoleLabel = (role: InstitutionUserRole, kind: OrgKind): string =>
  (kind === 'workforce' ? WORKFORCE_ROLE_LABELS[role] : undefined) ?? STAFF_ROLE_LABELS[role]

// The personas that open at least one workspace for this kind of org, with
// workforce wording (a member there is a participant, not an alum). `group`
// splits staff roles from the outside views (the people and companies served).
// A college role's office, so "Preview as" reads in the college's own office names (Washington & Jefferson's
// "Office of Development", not "Development").
const ROLE_OFFICE: Partial<Record<string, string>> = {
  ALUMNI_RELATIONS: 'alumni',
  DEVELOPMENT: 'development',
  CAREER_SERVICES: 'career',
  EXEC_ED: 'execed',
  WORKFORCE_PARTNER: 'workforce',
}

// features: the college's switched-on workspaces, so a college with the Workforce board off (a college sales demo) gets no
// "Workforce board" persona. names: its office names (officeNamesOf). Both optional: without them, every persona and the
// default labels.
export function demoPersonasFor(kind: OrgKind, tier: InstitutionTier, features: WorkspaceFeatures = { wioa: true }, names: Record<string, string> = {}): { key: string; label: string; group: 'all' | 'staff' | 'outside' }[] {
  const workforceKeys: string[] = ['all', ...WORKFORCE_STAFF_ROLES, 'MEMBER', 'EMPLOYER', 'EMPLOYER:hiring', 'EMPLOYER:outplacement', 'EMPLOYER:learning', 'EMPLOYER:grants', 'EMPLOYER:workforce', 'EMPLOYER:colleges', 'PARTNER']
  const wf = kind === 'workforce' ? { ...features, wioa: true } : features
  return DEMO_PERSONAS.filter(
    (p) =>
      (kind === 'workforce' ? workforceKeys.includes(p.key) : !p.key.startsWith('EMPLOYER:') && (p.key !== 'WORKFORCE_PARTNER' || features.wioa)) &&
      workspacesFor(new Set<AccessToken>(p.tokens), tier, wf, kind).length > 0,
  ).map((p) => ({
    key: p.key,
    group: p.key === 'all' ? 'all' : p.key === 'MEMBER' || p.key === 'PARTNER' || p.key.startsWith('EMPLOYER') ? 'outside' : 'staff',
    label:
      kind === 'workforce'
        ? ({ all: 'Everything (all roles)', MEMBER: 'Participant (job seeker)', EMPLOYER: 'Member company: whole company', 'EMPLOYER:hiring': 'Member company: hiring', 'EMPLOYER:outplacement': 'Member company: outplacement', 'EMPLOYER:learning': 'Member company: learning and development', 'EMPLOYER:grants': 'Member company: grants and RFPs', 'EMPLOYER:workforce': 'Member company: workforce development', 'EMPLOYER:colleges': 'Member company: college partnerships', PARTNER: 'Partner organization (a confirmed partner)' } as Record<string, string>)[p.key] ?? staffRoleLabel(p.key as InstitutionUserRole, kind)
        : p.key === 'all'
          ? 'Everything (all roles)'
          : (ROLE_OFFICE[p.key] && names[ROLE_OFFICE[p.key]!]) || p.label,
  }))
}

export function demoPersonaTokens(key: string | undefined): ReadonlySet<AccessToken> {
  const persona = DEMO_PERSONAS.find((p) => p.key === key) ?? DEMO_PERSONAS[0]
  return new Set<AccessToken>(persona.tokens)
}

export const STAFF_ROLE_LABELS: Record<InstitutionUserRole, string> = {
  INSTITUTION_ADMIN: 'Institution admin',
  ALUMNI_RELATIONS: 'Alumni Relations',
  DEVELOPMENT: 'Development',
  CAREER_SERVICES: 'Career Services',
  EMPLOYER_RELATIONS: 'Employer Relations',
  COACH: 'Coach',
  FACULTY: 'Faculty',
  EXEC_ED: 'Exec Ed',
  ACADEMIC_AFFAIRS: 'Academic Affairs',
  ENTREPRENEURSHIP: 'Entrepreneurship center',
  WORKFORCE_PARTNER: 'Workforce board partner',
  VIEWER: 'Viewer',
}

// Where the Home splash picture, logo and line are changed (Admin › Branding; Workforce Hub › Branding for a workforce organization), or null for someone who cannot change them:
// it needs the Admin workspace, and a demo guest pass is read-only.
export function brandingEditPath(ctx: { institution: { slug: string; orgType: InstitutionOrgType | null }; workspaces: readonly string[]; mode: string }): string | null {
  if (!ctx.workspaces.includes('admin') || ctx.mode === 'demo-guest') return null
  // A workforce organization's Branding is in the Workforce Hub (owner, 2026-11-18).
  return `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/${orgKindOf(ctx.institution.orgType) === 'workforce' ? 'workforce-hub' : 'admin'}/branding`
}

/** A duplicate tab hidden by hideWhenWorkspace: where the same screen lives for someone who can open both (owner, 2026-11-21). */
export const SAME_SCREEN_HOME: Record<string, { workspace: WorkspaceKey; tab: string }> = {
  'alumni:jobs': { workspace: 'career', tab: 'jobs' },
  'career:region': { workspace: 'alumni', tab: 'region' },
  'career:circles': { workspace: 'alumni', tab: 'connect' },
  'career:bridge': { workspace: 'execed', tab: 'bridge' },
}

/**
 * Pages that moved (owner, 2026-11-18): the old address redirects to the new one. Admin pages moved only for workforce
 * organizations (a college keeps them in Admin).
 */
export const MOVED_TABS: Partial<Record<WorkspaceKey, Record<string, { workspace: WorkspaceKey; tab: string; orgKind?: OrgKind }>>> = {
  hub: {
    applications: { workspace: 'wfhub', tab: 'applications' },
    grantlist: { workspace: 'wfhub', tab: 'grantlist' },
    funding: { workspace: 'wfhub', tab: 'opportunities' },
    grants: { workspace: 'wfhub', tab: 'grants' },
    public: { workspace: 'wfhub', tab: 'public' },
    ecosystem: { workspace: 'partnerhub', tab: 'ecosystem' },
    views: { workspace: 'partnerhub', tab: 'views' },
    system: { workspace: 'partnerhub', tab: 'system' },
    network: { workspace: 'partnerhub', tab: 'network' },
    learning: { workspace: 'education', tab: 'learning' },
    programs: { workspace: 'education', tab: 'programs' },
    enrollments: { workspace: 'education', tab: 'enrollments' },
    etpl: { workspace: 'education', tab: 'etpl' },
  },
  wfhub: {
    partners: { workspace: 'partnerhub', tab: 'partners' },
    ecosystem: { workspace: 'partnerhub', tab: 'ecosystem' },
    views: { workspace: 'partnerhub', tab: 'views' },
    system: { workspace: 'partnerhub', tab: 'system' },
    feed: { workspace: 'partnerhub', tab: 'feed' },
    groups: { workspace: 'partnerhub', tab: 'groups' },
  },
  admin: {
    branding: { workspace: 'wfhub', tab: 'branding', orgKind: 'workforce' },
    publicpage: { workspace: 'wfhub', tab: 'publicpage', orgKind: 'workforce' },
    board: { workspace: 'wfhub', tab: 'board', orgKind: 'workforce' },
    layoffdata: { workspace: 'wfhub', tab: 'layoffdata', orgKind: 'workforce' },
    related: { workspace: 'partnerhub', tab: 'related', orgKind: 'workforce' },
  },
}
