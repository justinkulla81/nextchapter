// The program builder: a setup wizard for an economic development organization, chamber or workforce board
// (first customer One Louisville). Seven steps she can take in any order or skip: organization, people, region,
// markets, campaign, rules, partners. Each finished step switches on parts of the program (modules) with their
// first real number. Then a to-do list built from her choices and from what happens next.
//
// Pure and client-safe: the shapes stored in Institution.enabledFeatures, their fail-soft readers, the steps,
// tracks, modules and rules, the spreadsheet parser and the to-do builder. Reads are in ./program-builder-data.ts.
//
// Storage (all fail-soft JSON on Institution.enabledFeatures, merged key by key so other builds' keys survive):
// - enabledFeatures.programBuilder: steps, region, campaigns, people queue, partners queue, rules, to-do state.
// - enabledFeatures.trackedMarkets: the CBSA codes of her markets (another build writes this too: a list of strings).
// - enabledFeatures.marketTracks: { [cbsa]: TrackKey[] }, the switches per market.

export const STEP_KEYS = ['org', 'people', 'region', 'markets', 'campaign', 'rules', 'partners'] as const
export type StepKey = (typeof STEP_KEYS)[number]
export const isStepKey = (v: unknown): v is StepKey => typeof v === 'string' && (STEP_KEYS as readonly string[]).includes(v)

export interface StepDef {
  key: StepKey
  title: string
  /** One plain line: what this step is and why. */
  line: string
}

export const STEPS: StepDef[] = [
  { key: 'org', title: 'Your organization', line: 'Your name, logo and what you do. Job seekers and partners see this on every page.' },
  { key: 'people', title: 'Your team', line: 'Who works on the program with you. Nothing is sent until you say so.' },
  { key: 'region', title: 'Your region', line: 'The counties you serve and the jobs you care about. Everything else is counted from here.' },
  { key: 'markets', title: 'Your markets', line: 'Cities you recruit from. For each, switch on what you want to follow.' },
  { key: 'campaign', title: 'Your campaign', line: 'A page of your live jobs for one market, with a tracked link you can put in an ad.' },
  { key: 'rules', title: 'Your rules', line: 'A few choices about posting, privacy and sign-in. The safest option is already picked.' },
  { key: 'partners', title: 'Your partners', line: 'Counties, colleges, your workforce board, chambers and neighbors. Each gets its own short setup.' },
]

/** A partner organization she invited gets the short version, for its own area. */
export const PARTNER_STEP_KEYS: StepKey[] = ['org', 'people', 'region', 'rules']
export const stepsFor = (variant: 'full' | 'partner'): StepDef[] => (variant === 'partner' ? STEPS.filter((s) => PARTNER_STEP_KEYS.includes(s.key)) : STEPS)

// ── Tracks: what she follows in each market ─────────────────────────────

export const TRACK_KEYS = ['layoffs', 'jobs', 'pay', 'incentives', 'retraining'] as const
export type TrackKey = (typeof TRACK_KEYS)[number]
export const isTrackKey = (v: unknown): v is TrackKey => typeof v === 'string' && (TRACK_KEYS as readonly string[]).includes(v)
export const TRACKS: { key: TrackKey; label: string; line: string }[] = [
  { key: 'layoffs', label: 'Layoffs', line: 'New layoff notices there, and which of your jobs those workers fit.' },
  { key: 'jobs', label: 'Job analysis', line: 'What is hiring there: openings, top roles and employers, AI exposure.' },
  { key: 'pay', label: 'Pay and costs', line: 'Pay after housing and prices there, against your region.' },
  { key: 'incentives', label: 'Incentives', line: 'Programs that pay people to move to your region.' },
  { key: 'retraining', label: 'Retraining', line: 'Colleges and training there, for people changing careers.' },
]
/** The tracks a new market starts with. */
export const DEFAULT_TRACKS: TrackKey[] = ['layoffs', 'jobs', 'pay']

// ── Modules: the parts of the program a step switches on ────────────────

export const MODULE_KEYS = ['hiring', 'layoffs', 'markets', 'campaigns', 'internships', 'retraining', 'grants', 'partners', 'reports'] as const
export type ModuleKey = (typeof MODULE_KEYS)[number]
export const MODULES: { key: ModuleKey; label: string; /** What it shows once there is data. */ willShow: string; /** The step that switches it on. */ by: StepKey[] }[] = [
  { key: 'hiring', label: 'Hiring', willShow: 'Your region’s jobs, and jobs your employers post with you.', by: ['region', 'rules'] },
  { key: 'layoffs', label: 'Layoffs and rapid response', willShow: 'Layoff notices (WARN) in your counties as they are filed.', by: ['region'] },
  { key: 'markets', label: 'Relocation and market tracking', willShow: 'Layoffs, jobs and pay in the cities you recruit from.', by: ['markets'] },
  { key: 'campaigns', label: 'Campaigns', willShow: 'Visits and sign-ups from each campaign link.', by: ['campaign'] },
  { key: 'internships', label: 'Internships and early career', willShow: 'Entry-level jobs and internships in your region.', by: ['region'] },
  { key: 'retraining', label: 'Retraining and skills', willShow: 'Colleges and training in your counties.', by: ['region'] },
  { key: 'grants', label: 'Grants and RFPs', willShow: 'Open grants and requests for proposals your organization can apply for.', by: ['region'] },
  { key: 'partners', label: 'Partners and members', willShow: 'The organizations working with you, and who joined.', by: ['partners', 'people'] },
  { key: 'reports', label: 'Reports', willShow: 'One report across all of it, for your board and funders.', by: ['org'] },
]

/** A module is on once any step that switches it on is done (skipping does not switch anything on). */
export function activeModules(state: ProgramState): ModuleKey[] {
  return MODULES.filter((m) => m.by.some((s) => state.steps[s]?.status === 'done')).map((m) => m.key)
}

// ── Rules ────────────────────────────────────────────────────────────────

export interface Rules {
  whoPosts: 'members' | 'anyone' | 'team'
  approval: 'every' | 'first'
  applicants: 'consent' | 'counts'
  partnerCadence: 'monthly' | 'weekly' | 'news'
  twoFactor: 'required' | 'optional'
}
/** The safest, most common choices. */
export const DEFAULT_RULES: Rules = { whoPosts: 'members', approval: 'every', applicants: 'consent', partnerCadence: 'monthly', twoFactor: 'required' }

type Opt<T extends string> = { value: T; label: string; means: string }
export const RULE_CHOICES: { [K in keyof Rules]: { question: string; options: Opt<Rules[K]>[] } } = {
  whoPosts: {
    question: 'Who can post jobs?',
    options: [
      { value: 'members', label: 'Member companies', means: 'Your member companies post free. Others ask you first.' },
      { value: 'anyone', label: 'Any employer in your region', means: 'Any employer in your counties can post.' },
      { value: 'team', label: 'Only your team', means: 'Only your team posts jobs, for employers.' },
    ],
  },
  approval: {
    question: 'Who approves a post?',
    options: [
      { value: 'every', label: 'You approve every post', means: 'Nothing goes live until your team says yes.' },
      { value: 'first', label: 'Approve the first, then trust', means: 'You approve an employer’s first post; later ones go live.' },
    ],
  },
  applicants: {
    question: 'What do employers see about applicants?',
    options: [
      { value: 'consent', label: 'Only what the applicant shares', means: 'An employer sees a name and résumé only when the applicant says yes.' },
      { value: 'counts', label: 'Counts only', means: 'Employers see how many applied, never who.' },
    ],
  },
  partnerCadence: {
    question: 'How often do partners hear from you?',
    options: [
      { value: 'monthly', label: 'Monthly', means: 'One update a month with what changed.' },
      { value: 'weekly', label: 'Weekly', means: 'A short update every Monday.' },
      { value: 'news', label: 'Only when something happens', means: 'A note when there is a layoff, a big hire or a new grant.' },
    ],
  },
  twoFactor: {
    question: 'Two-step sign-in for your team?',
    options: [
      { value: 'required', label: 'Required', means: 'Each person on your team sets up a second step when they sign in.' },
      { value: 'optional', label: 'Optional', means: 'Each person chooses.' },
    ],
  },
}

export function readRules(v: unknown): Rules {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const out = { ...DEFAULT_RULES }
  for (const k of Object.keys(RULE_CHOICES) as (keyof Rules)[]) {
    const val = o[k]
    if (RULE_CHOICES[k].options.some((x) => x.value === val)) (out as Record<string, unknown>)[k] = val
  }
  return out
}

// ── People and partners ─────────────────────────────────────────────────

export const TEAM_ROLES = [
  { value: 'INSTITUTION_ADMIN', label: 'Director (admin)', sees: 'Everything, and can change settings and invite people.' },
  { value: 'WORKFORCE_PARTNER', label: 'Program team', sees: 'Markets, campaigns, layoffs and to-dos. Can act on them.' },
  { value: 'EMPLOYER_RELATIONS', label: 'Business services', sees: 'Employers, job posts to approve and layoffs to answer.' },
  { value: 'CAREER_SERVICES', label: 'Career center', sees: 'Job seekers and the jobs they fit.' },
] as const
export type TeamRole = (typeof TEAM_ROLES)[number]['value']
export const isTeamRole = (v: unknown): v is TeamRole => TEAM_ROLES.some((r) => r.value === v)

export const PARTNER_KINDS = [
  { value: 'COUNTY', label: 'County', eco: 'OTHER', sees: 'Jobs, layoffs and people in their county.', does: 'Shares layoff news and runs their own short setup.' },
  { value: 'COLLEGE', label: 'College', eco: 'COLLEGE', sees: 'The jobs and skills employers here ask for.', does: 'Lists programs and gets graduates in front of employers.' },
  { value: 'WORKFORCE_BOARD', label: 'Workforce board', eco: 'WORKFORCE_BOARD', sees: 'Layoffs and the people who need help next.', does: 'Takes rapid response and training referrals.' },
  { value: 'CHAMBER', label: 'Chamber', eco: 'CHAMBER', sees: 'Member companies’ jobs and who is hiring.', does: 'Brings members in to post jobs free.' },
  { value: 'NEIGHBOR', label: 'Neighboring region', eco: 'ECON_DEV', sees: 'People moving between your regions.', does: 'Sends relocators your way, and you send theirs.' },
  { value: 'MEMBER', label: 'Member company', eco: 'EMPLOYER', sees: 'Their own jobs, applicants who said yes, and layoff help.', does: 'Posts jobs free.' },
] as const
export type PartnerKind = (typeof PARTNER_KINDS)[number]['value']
export const isPartnerKind = (v: unknown): v is PartnerKind => PARTNER_KINDS.some((k) => k.value === v)

export interface QueuedPerson {
  id: string
  name: string
  email: string
  role: TeamRole
  queuedAt: string
  sentAt?: string
}
export interface QueuedPartner {
  id: string
  name: string
  kind: PartnerKind
  email?: string
  queuedAt: string
  /** The EcosystemPartner row made for it when she sent it (its invite link). */
  partnerId?: string
  sentAt?: string
}

export interface Campaign {
  id: string
  cbsa: string
  headline: string
  createdAt: string
}

export interface StepState {
  status: 'done' | 'skipped'
  at: string
}

export interface ProgramState {
  v: 1
  steps: Partial<Record<StepKey, StepState>>
  region: { counties: string[]; jobKinds: string[]; flaggedEmployers: string[] }
  campaigns: Campaign[]
  people: QueuedPerson[]
  partners: QueuedPartner[]
  rules: Rules
  startedAt: string | null
  todos: Record<string, { state: 'done' | 'dismissed'; at: string }>
}

export const EMPTY_STATE: ProgramState = {
  v: 1,
  steps: {},
  region: { counties: [], jobKinds: [], flaggedEmployers: [] },
  campaigns: [],
  people: [],
  partners: [],
  rules: DEFAULT_RULES,
  startedAt: null,
  todos: {},
}

const strs = (v: unknown, max = 200): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 200)).slice(0, max) : [])
const iso = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])

/** Reads the stored program, dropping anything malformed. Never throws. */
export function readProgram(enabledFeatures: unknown): ProgramState {
  const raw = (enabledFeatures as { programBuilder?: unknown } | null)?.programBuilder
  if (!raw || typeof raw !== 'object') return structuredClone(EMPTY_STATE)
  const o = raw as Record<string, unknown>
  const steps: ProgramState['steps'] = {}
  const so = (o.steps && typeof o.steps === 'object' ? o.steps : {}) as Record<string, unknown>
  for (const k of STEP_KEYS) {
    const s = so[k] as { status?: unknown; at?: unknown } | undefined
    if (s && (s.status === 'done' || s.status === 'skipped') && iso(s.at)) steps[k] = { status: s.status, at: s.at as string }
  }
  const r = (o.region && typeof o.region === 'object' ? o.region : {}) as Record<string, unknown>
  const todos: ProgramState['todos'] = {}
  const to = (o.todos && typeof o.todos === 'object' ? o.todos : {}) as Record<string, { state?: unknown; at?: unknown }>
  for (const [k, t] of Object.entries(to)) if (t && (t.state === 'done' || t.state === 'dismissed') && iso(t.at)) todos[k.slice(0, 200)] = { state: t.state, at: t.at as string }
  return {
    v: 1,
    steps,
    region: { counties: strs(r.counties), jobKinds: strs(r.jobKinds, 20), flaggedEmployers: strs(r.flaggedEmployers, 50) },
    campaigns: arr(o.campaigns).flatMap((c) =>
      typeof c.id === 'string' && typeof c.cbsa === 'string' && typeof c.headline === 'string' && iso(c.createdAt)
        ? [{ id: c.id, cbsa: c.cbsa, headline: c.headline.slice(0, 120), createdAt: c.createdAt as string }]
        : [],
    ).slice(0, 50),
    people: arr(o.people).flatMap((p) =>
      typeof p.id === 'string' && typeof p.email === 'string' && isTeamRole(p.role) && iso(p.queuedAt)
        ? [{ id: p.id, name: typeof p.name === 'string' ? p.name : '', email: p.email, role: p.role, queuedAt: p.queuedAt as string, ...(iso(p.sentAt) ? { sentAt: p.sentAt as string } : {}) }]
        : [],
    ).slice(0, 500),
    partners: arr(o.partners).flatMap((p) =>
      typeof p.id === 'string' && typeof p.name === 'string' && isPartnerKind(p.kind) && iso(p.queuedAt)
        ? [{
            id: p.id, name: p.name, kind: p.kind, queuedAt: p.queuedAt as string,
            ...(typeof p.email === 'string' && p.email ? { email: p.email } : {}),
            ...(typeof p.partnerId === 'string' ? { partnerId: p.partnerId } : {}),
            ...(iso(p.sentAt) ? { sentAt: p.sentAt as string } : {}),
          }]
        : [],
    ).slice(0, 500),
    rules: readRules(o.rules),
    startedAt: iso(o.startedAt),
    todos,
  }
}

/** Her markets: trackedMarkets (a list of CBSA codes, written by other builds too) and the switches for each. */
export function readMarkets(enabledFeatures: unknown): { cbsa: string; tracks: TrackKey[] }[] {
  const ef = (enabledFeatures ?? {}) as { trackedMarkets?: unknown; marketTracks?: unknown }
  const list = Array.isArray(ef.trackedMarkets)
    ? ef.trackedMarkets.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof (x as { cbsa?: unknown }).cbsa === 'string' ? (x as { cbsa: string }).cbsa : null))
    : []
  const tracks = (ef.marketTracks && typeof ef.marketTracks === 'object' ? ef.marketTracks : {}) as Record<string, unknown>
  const seen = new Set<string>()
  const out: { cbsa: string; tracks: TrackKey[] }[] = []
  for (const c of list) {
    if (!c || !/^\d{5}$/.test(c) || seen.has(c)) continue
    seen.add(c)
    const t = tracks[c]
    out.push({ cbsa: c, tracks: Array.isArray(t) ? t.filter(isTrackKey) : [...DEFAULT_TRACKS] })
  }
  return out.slice(0, 25)
}

/** Where she is: the first step neither done nor skipped, how many are done, and whether the program is started. */
export function progress(state: ProgramState, variant: 'full' | 'partner' = 'full') {
  const steps = stepsFor(variant)
  const done = steps.filter((s) => state.steps[s.key]?.status === 'done').length
  const next = steps.find((s) => !state.steps[s.key])?.key ?? null
  return { done, total: steps.length, next, started: !!state.startedAt }
}

// ── The people spreadsheet ───────────────────────────────────────────────

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
export const isEmail = (s: string) => EMAIL.test(s.trim())

/**
 * Rows from a pasted spreadsheet or a CSV file: any column holding an address is the email, the first other
 * column the name, and a third column the organization. A header row and blank or broken rows are skipped and counted.
 */
export function parsePeopleRows(text: string, max = 500): { rows: { name: string; email: string; org: string }[]; skipped: number } {
  const rows: { name: string; email: string; org: string }[] = []
  let skipped = 0
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const cells = splitCsvLine(line).map((c) => c.trim())
    const ei = cells.findIndex((c) => isEmail(c))
    if (ei < 0) {
      if (!/e-?mail/i.test(line)) skipped++
      continue
    }
    const email = cells[ei].toLowerCase()
    if (seen.has(email)) continue
    seen.add(email)
    const others = cells.filter((_, i) => i !== ei)
    rows.push({ email, name: (others[0] ?? '').slice(0, 120), org: (others[1] ?? '').slice(0, 160) })
    if (rows.length >= max) break
  }
  return { rows, skipped }
}

function splitCsvLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t')
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q
    } else if ((ch === ',' || ch === ';') && !q) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

// ── To-dos ───────────────────────────────────────────────────────────────

export type TodoKind =
  | 'send_invites'
  | 'invite_partners'
  | 'tell_members'
  | 'ask_employers'
  | 'share_campaign'
  | 'approve_posts'
  | 'market_layoffs'
  | 'region_layoff'
  | 'partner_joined'
  | 'campaign_visits'
  | 'finish_step'

export interface TodoAction {
  label: string
  /** A page of the portal, or a mailto:/compose link she sends herself. */
  href?: string
  /** A server action the to-do list runs on click ("send the queued invites"). */
  run?: 'send_invites' | 'invite_partners'
}

export interface Todo {
  key: string
  kind: TodoKind
  title: string
  why: string
  action: TodoAction
  /** A draft she copies or opens in her own mail (never sent for her). */
  draft?: { subject: string; body: string; to?: string }
  /** Newest-first ordering among things that happened. */
  at?: string
}

/** What has happened since: read on each visit with bounded queries. */
export interface TodoSignals {
  /** The portal's root path (…/<slug>); pages hang off it. */
  base: string
  /** The portal's full public address, for drafts she sends. */
  publicUrl: string
  orgName: string
  homeCity: string
  /** Layoff notices in her markets in the last 14 days. */
  marketLayoffs: { id: string; employer: string; city: string; cbsa: string; workers: number | null; date: string | null }[]
  /** Layoff notices in her own region with no response yet. */
  regionLayoffs: { id: string; employer: string; workers: number | null; date: string | null }[]
  postsWaiting: number
  partnersJoined: { id: string; name: string; at: string | null }[]
  /** Visits per campaign since it started. */
  campaignVisits: Record<string, number>
  /** The market name for each CBSA she follows. */
  marketNames: Record<string, string>
  /** The public link for each campaign, or null when the page is not built for her region yet. */
  campaignLinks: Record<string, string | null>
}

const mailto = (d: { subject: string; body: string; to?: string }) =>
  `mailto:${encodeURIComponent(d.to ?? '')}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`
export const draftHref = mailto

/**
 * The to-do list: from her choices (queued invites, flagged employers, a campaign to share) and from what happened
 * (a layoff in one of her markets, a post to approve, a partner who joined, a campaign's first visits). Done and
 * dismissed items stay hidden; a new event has a new key, so it comes back as a new item.
 */
export function buildTodos(state: ProgramState, s: TodoSignals): Todo[] {
  const out: Todo[] = []
  const unsent = state.people.filter((p) => !p.sentAt)
  if (unsent.length) {
    out.push({
      key: `send_invites:${unsent.length}:${unsent[unsent.length - 1].id}`,
      kind: 'send_invites',
      title: `Send ${unsent.length} team invite${unsent.length === 1 ? '' : 's'}`,
      why: `${unsent.slice(0, 3).map((p) => p.name || p.email).join(', ')}${unsent.length > 3 ? ` and ${unsent.length - 3} more` : ''} are waiting. Each gets a sign-in email from NextChapter.`,
      action: { label: 'Send the invites', run: 'send_invites' },
    })
  }
  const partnersUnsent = state.partners.filter((p) => !p.sentAt)
  if (partnersUnsent.length) {
    out.push({
      key: `invite_partners:${partnersUnsent.length}:${partnersUnsent[partnersUnsent.length - 1].id}`,
      kind: 'invite_partners',
      title: `Make invite links for ${partnersUnsent.length} partner${partnersUnsent.length === 1 ? '' : 's'}`,
      why: 'Each gets its own link. You send the message from your own email.',
      action: { label: 'Make the links', run: 'invite_partners' },
    })
  }
  if (state.steps.rules?.status === 'done' && state.rules.whoPosts === 'members') {
    const d = {
      subject: `Post your jobs free with ${s.orgName}`,
      body: `Hello,\n\nAs a member, you can now post your open jobs free with ${s.orgName}. They go in front of people looking for work in our region, and people we are recruiting to ${s.homeCity}.\n\nSign in to post here: ${s.publicUrl}\n\nThank you,`,
    }
    out.push({ key: 'tell_members', kind: 'tell_members', title: 'Tell members they can post jobs free', why: 'You chose member companies as the ones who post. A short note gets the first jobs in.', action: { label: 'Open the draft', href: mailto(d) }, draft: d })
  }
  for (const e of state.region.flaggedEmployers) {
    const d = {
      subject: `Your jobs in front of people moving to ${s.homeCity}`,
      body: `Hello,\n\n${s.orgName} is bringing professionals to the ${s.homeCity} region, and ${e}'s jobs are not in front of them yet. Could you post your open roles with us, or send me the link to your careers site? It is free.\n\nThank you,`,
    }
    out.push({ key: `ask_employer:${e.toLowerCase()}`, kind: 'ask_employers', title: `Ask ${e} to post its jobs`, why: 'You flagged it as a large employer whose jobs are missing.', action: { label: 'Open the draft', href: mailto(d) }, draft: d })
  }
  for (const c of state.campaigns) {
    const link = s.campaignLinks[c.id]
    const market = s.marketNames[c.cbsa] ?? 'this market'
    if (link) {
      const d = { subject: `Campaign link for ${market}`, body: `Here is the tracked link for our ${market} campaign. Please use it as the ad's destination so every visit is counted:\n\n${link}\n\nHeadline: ${c.headline}` }
      out.push({ key: `share_campaign:${c.id}`, kind: 'share_campaign', title: `Share the ${market} campaign link with your ad team`, why: 'Every visit through this link is counted for this market.', action: { label: 'Open the draft', href: mailto(d) }, draft: d })
    }
    const visits = s.campaignVisits[c.id] ?? 0
    if (visits > 0) {
      const band = visits >= 100 ? 100 : visits >= 10 ? 10 : 1
      out.push({ key: `campaign_visits:${c.id}:${band}`, kind: 'campaign_visits', title: `${market} campaign: ${visits} visit${visits === 1 ? '' : 's'} so far`, why: 'People opened your campaign page. See which jobs they looked at.', action: { label: 'See the campaign', href: `${s.base}/admin#program-campaigns` } })
    }
  }
  if (s.postsWaiting > 0) {
    out.push({ key: `approve_posts:${s.postsWaiting}`, kind: 'approve_posts', title: `Approve ${s.postsWaiting} job post${s.postsWaiting === 1 ? '' : 's'}`, why: state.rules.approval === 'every' ? 'You chose to approve every post. These are waiting.' : 'An employer’s first post waits for you.', action: { label: 'Review the posts', href: `${s.base + '/hub'}/employerjobs` } })
  }
  for (const n of s.regionLayoffs.slice(0, 3)) {
    out.push({ key: `region_layoff:${n.id}`, kind: 'region_layoff', title: `${n.employer}: ${n.workers ? `${n.workers.toLocaleString('en-US')} jobs` : 'layoff'} in your region`, why: 'A layoff notice with no response yet. Reach the company now to plan rapid response.', action: { label: 'Plan the response', href: `${s.base + '/hub'}/layoffs` }, at: n.date ?? undefined })
  }
  const byMarket = new Map<string, TodoSignals['marketLayoffs']>()
  for (const n of s.marketLayoffs) byMarket.set(n.cbsa, [...(byMarket.get(n.cbsa) ?? []), n])
  for (const [cbsa, ns] of byMarket) {
    const workers = ns.reduce((t, n) => t + (n.workers ?? 0), 0)
    const name = s.marketNames[cbsa] ?? ns[0].city
    out.push({
      key: `market_layoffs:${cbsa}:${ns.map((n) => n.id).sort().join(',').slice(0, 120)}`,
      kind: 'market_layoffs',
      title: `This week's layoffs in ${name}: ${ns.length} notice${ns.length === 1 ? '' : 's'}${workers ? `, ${workers.toLocaleString('en-US')} workers` : ''}`,
      why: `${ns.slice(0, 2).map((n) => n.employer).join(' and ')}${ns.length > 2 ? ' and others' : ''}. People you could recruit to ${s.homeCity}.`,
      action: { label: 'See who they are', href: `${s.base}/admin#program-markets` },
      at: ns[0].date ?? undefined,
    })
  }
  for (const p of s.partnersJoined.slice(0, 5)) {
    out.push({ key: `partner_joined:${p.id}`, kind: 'partner_joined', title: `${p.name} asked to join`, why: 'A partner opened your invite. Confirm them so they get their own setup.', action: { label: 'Confirm them', href: `${s.base + '/partner-hub'}/ecosystem` }, at: p.at ?? undefined })
  }
  return out.filter((t) => !state.todos[t.key])
}

/** The demo's pre-filled program, so it can be shown without a login. */
export function demoProgram(now: Date, opts: { counties: string[]; markets: string[]; homeCbsa: string }): { state: ProgramState; markets: { cbsa: string; tracks: TrackKey[] }[] } {
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString()
  const done = (d: number): StepState => ({ status: 'done', at: at(d) })
  return {
    state: {
      v: 1,
      steps: { org: done(6), people: done(6), region: done(5), markets: done(5), campaign: done(4), rules: done(4), partners: done(3) },
      region: { counties: opts.counties, jobKinds: ['11', '13', '15', '29'], flaggedEmployers: ['Brown-Forman', 'Papa John’s'] },
      campaigns: opts.markets.slice(0, 1).map((cbsa) => ({ id: 'pb-demo-1', cbsa, headline: 'Your next job is in Louisville. Lower costs, real openings.', createdAt: at(4) })),
      people: [
        { id: 'p-demo-1', name: 'Sample teammate', email: 'teammate@example.com', role: 'WORKFORCE_PARTNER', queuedAt: at(6) },
        { id: 'p-demo-2', name: 'Sample business lead', email: 'business@example.com', role: 'EMPLOYER_RELATIONS', queuedAt: at(6) },
      ],
      partners: [
        { id: 'o-demo-1', name: 'KentuckianaWorks', kind: 'WORKFORCE_BOARD', queuedAt: at(3) },
        { id: 'o-demo-2', name: 'Jefferson Community and Technical College', kind: 'COLLEGE', queuedAt: at(3) },
        { id: 'o-demo-3', name: 'Southern Indiana chamber', kind: 'CHAMBER', queuedAt: at(3) },
      ],
      rules: DEFAULT_RULES,
      startedAt: at(3),
      todos: {},
    },
    markets: opts.markets.map((cbsa, i) => ({ cbsa, tracks: i === 0 ? ['layoffs', 'jobs', 'pay', 'incentives'] : [...DEFAULT_TRACKS] })),
  }
}

/** A short random id for a queued item or a campaign (client or server). */
export const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`
