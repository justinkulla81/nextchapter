// The program builder: Admin › Overview for an economic development organization, chamber or workforce board (first
// customer One Louisville). The steps are the setup registry (src/lib/workforce/setup-sequence.ts, in the owner's order:
// organization, people, region, markets, campaign, rules, partners), each skippable. A finished step switches on parts of the
// program (modules) with their first real number. After "Start my program", a to-do list built from her choices and from what
// happens next.
//
// Pure and client-safe: the shapes stored in Institution.enabledFeatures, their fail-soft readers, tracks, modules and rules,
// and the to-do builder. Reads are in ./program-builder-data.ts.
//
// Storage (fail-soft JSON on Institution.enabledFeatures, merged key by key so other features' keys stay):
// - programBuilder: explicit step marks, region choices, campaigns, rules, startedAt, to-do state.
// - trackedMarkets: the CBSA codes of her markets (the setup's own list, up to MAX_TRACKED_MARKETS).
// - marketTracks: { [cbsa]: TrackKey[] }, the switches per market.
// - setupDrafts: { staff, partners, companies }: the lists she prepared; nothing is sent until she presses Send on a to-do.
// - setupSkipped: the steps she skipped (the setup's own list).

import { MAX_TRACKED_MARKETS, type SetupStep, type SetupStepKey } from './setup-sequence'

export type StepKey = SetupStepKey

/** A partner organization she invited gets the short version, for its own area. */
export const PARTNER_STEP_KEYS: StepKey[] = ['org', 'people', 'region', 'rules']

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
  { key: 'partners', label: 'Partners and members', willShow: 'The organizations working with you, and who joined.', by: ['partners'] },
  { key: 'reports', label: 'Reports', willShow: 'One report across all of it, for your board and funders.', by: ['org'] },
]

/** A module is on once any step that switches it on is done (skipping does not switch anything on). */
export function activeModules(steps: Pick<SetupStep, 'key' | 'done'>[]): ModuleKey[] {
  const done = new Set(steps.filter((s) => s.done).map((s) => s.key))
  return MODULES.filter((m) => m.by.some((k) => done.has(k))).map((m) => m.key)
}

/** The modules a step switches on that were not on before it. */
export function newlyActive(before: Pick<SetupStep, 'key' | 'done'>[], after: Pick<SetupStep, 'key' | 'done'>[]): ModuleKey[] {
  const was = new Set(activeModules(before))
  return activeModules(after).filter((m) => !was.has(m))
}

// ── Rules ────────────────────────────────────────────────────────────────

export interface Rules {
  whoPosts: 'members' | 'anyone' | 'team'
  approval: 'every' | 'first'
  applicants: 'consent' | 'counts'
  partnerCadence: 'monthly' | 'weekly' | 'news'
}
/** The safest, most common choices. */
export const DEFAULT_RULES: Rules = { whoPosts: 'members', approval: 'every', applicants: 'consent', partnerCadence: 'monthly' }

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

// ── Send lists (people, partners, member companies) ─────────────────────

export const DRAFT_KINDS = ['staff', 'partners', 'companies'] as const
export type DraftKind = (typeof DRAFT_KINDS)[number]
export const isDraftKind = (v: unknown): v is DraftKind => typeof v === 'string' && (DRAFT_KINDS as readonly string[]).includes(v)
export interface SetupDraft {
  /** The pasted list, exactly as previewed; the send parses it again (src/lib/workforce/bulk-invite.ts). */
  text: string
  /** The access preset or option for rows that do not give one. */
  option: string
  /** Rows the preview said are ready. */
  rows: number
  at: string
}
export type SetupDrafts = Partial<Record<DraftKind, SetupDraft>>

/** enabledFeatures.setupDrafts, dropping anything malformed. */
export function readDrafts(enabledFeatures: unknown): SetupDrafts {
  const o = (enabledFeatures as { setupDrafts?: unknown } | null)?.setupDrafts
  if (!o || typeof o !== 'object') return {}
  const out: SetupDrafts = {}
  for (const k of DRAFT_KINDS) {
    const d = (o as Record<string, unknown>)[k] as Partial<SetupDraft> | undefined
    if (d && typeof d.text === 'string' && d.text.trim() && typeof d.at === 'string') out[k] = { text: d.text.slice(0, 200_000), option: typeof d.option === 'string' ? d.option : '', rows: typeof d.rows === 'number' ? d.rows : 0, at: d.at }
  }
  return out
}

export interface Campaign {
  id: string
  cbsa: string
  headline: string
  createdAt: string
  /** Its campaign link's key (enabledFeatures.campaignLinks): shared as /i/<slug>/c/<link>, counted in the Campaign report. */
  link?: string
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
  rules: Rules
  startedAt: string | null
  todos: Record<string, { state: 'done' | 'dismissed'; at: string }>
}

export const EMPTY_STATE: ProgramState = {
  v: 1,
  steps: {},
  region: { counties: [], jobKinds: [], flaggedEmployers: [] },
  campaigns: [],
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
  for (const k of ['org', 'people', 'region', 'markets', 'campaign', 'rules', 'partners'] as const) {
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
        ? [{ id: c.id, cbsa: c.cbsa, headline: c.headline.slice(0, 120), createdAt: c.createdAt as string, ...(typeof c.link === 'string' && /^[a-z0-9-]{1,40}$/.test(c.link) ? { link: c.link } : {}) }]
        : [],
    ).slice(0, 50),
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
  return out.slice(0, MAX_TRACKED_MARKETS)
}

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
export const isEmail = (s: string) => EMAIL.test(s.trim())

// ── The standing setup to-do list ─────────────────────────────────────────
// Everything not finished stays as a to-do until it is done or dismissed (owner, 2026-12-21): each setup step not done, each
// send list not sent, a market with no track on, and the gaps a finished step can leave (no logo, no member companies). Done is
// decided by the same checks as the setup steps (SETUP_STEPS), so an item leaves on its own. A one-click draft (a note to
// members, an ask to an employer, a campaign link for the ad team) has no check of its own: clicking it marks it done.
// Event to-dos (a layoff, a post to approve, a partner who joined) come from the organization's live feed, not from here.

export type TodoKind =
  | 'finish_step'
  | 'send_staff'
  | 'send_partners'
  | 'send_companies'
  | 'market_tracks'
  | 'add_logo'
  | 'import_members'
  | 'tell_members'
  | 'ask_employer'
  | 'share_campaign'

export interface TodoAction {
  label: string
  /** A page of the portal, or a mailto: link she sends herself. */
  href?: string
  /** Open this setup step in place. */
  step?: StepKey
  /** Send this list (a server action on click). */
  run?: DraftKind
}

export interface Todo {
  key: string
  kind: TodoKind
  title: string
  why: string
  action: TodoAction
  /** A draft she copies or opens in her own mail (never sent for her). */
  draft?: { subject: string; body: string; to?: string }
  /** Leaves the list when clicked (no completion check of its own). */
  doneOnClick?: boolean
}

export interface TodoInput {
  steps: Pick<SetupStep, 'key' | 'title' | 'why' | 'done'>[]
  state: ProgramState
  drafts: SetupDrafts
  markets: { cbsa: string; tracks: TrackKey[] }[]
  marketNames: Record<string, string>
  /** The public link for each campaign, or null when its page is not built yet. */
  campaignLinks: Record<string, string | null>
  orgName: string
  homeCity: string
  /** The portal's full public address, for drafts she sends. */
  publicUrl: string
  /** Admin › Overview, where every step opens (?step=<key>). */
  setupHref: string
  hasLogo: boolean
  memberCompanies: number
  /** Steps that do not apply (the short version for an invited partner). */
  only?: StepKey[]
}

const mailto = (d: { subject: string; body: string; to?: string }) =>
  `mailto:${encodeURIComponent(d.to ?? '')}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`
export const draftHref = mailto

/** Every open setup to-do, before dismissals (see splitTodos). */
export function buildSetupTodos(t: TodoInput): Todo[] {
  const out: Todo[] = []
  const step = (k: StepKey) => t.steps.find((s) => s.key === k)
  const applies = (k: StepKey) => !t.only || t.only.includes(k)
  for (const s of t.steps) {
    if (s.done || !applies(s.key)) continue
    out.push({ key: `step:${s.key}`, kind: 'finish_step', title: `Finish: ${s.title.charAt(0).toLowerCase()}${s.title.slice(1)}`, why: s.why, action: { label: 'Open this step', step: s.key, href: `${t.setupHref}?step=${s.key}` } })
  }
  const SEND: Record<DraftKind, { kind: TodoKind; title: (n: number) => string; why: string; label: string }> = {
    staff: { kind: 'send_staff', title: (n) => `Send ${n} team invite${n === 1 ? '' : 's'}`, why: 'Your team list is ready. Each person gets a sign-in email from NextChapter when you press Send.', label: 'Send the invites' },
    partners: { kind: 'send_partners', title: (n) => `Invite ${n} partner${n === 1 ? '' : 's'}`, why: 'Your partner list is ready. A contact with an email gets an invitation; for the rest you get a link to send yourself.', label: 'Send the invitations' },
    companies: { kind: 'send_companies', title: (n) => `Add ${n} member compan${n === 1 ? 'y' : 'ies'}`, why: 'Your member list is ready to import.', label: 'Import the list' },
  }
  for (const k of DRAFT_KINDS) {
    const d = t.drafts[k]
    if (!d || d.rows <= 0) continue
    out.push({ key: `${SEND[k].kind}:${d.at}`, kind: SEND[k].kind, title: SEND[k].title(d.rows), why: SEND[k].why, action: { label: SEND[k].label, run: k } })
  }
  for (const m of t.markets) {
    if (m.tracks.length) continue
    const name = t.marketNames[m.cbsa] ?? 'a market'
    out.push({ key: `market_tracks:${m.cbsa}`, kind: 'market_tracks', title: `Switch on a track for ${name}`, why: 'You follow this market but nothing is switched on, so nothing shows for it.', action: { label: 'Choose what to follow', step: 'markets', href: `${t.setupHref}?step=markets` } })
  }
  if (step('org')?.done && !t.hasLogo && applies('org')) {
    out.push({ key: 'add_logo', kind: 'add_logo', title: 'Add your logo', why: 'Your pages show your name; a logo makes them yours at a glance.', action: { label: 'Add a logo', step: 'org', href: `${t.setupHref}?step=org` } })
  }
  if (step('partners')?.done && t.memberCompanies === 0 && !t.drafts.companies && applies('partners')) {
    out.push({ key: 'import_members', kind: 'import_members', title: 'Import your member companies', why: 'Their layoffs and openings show up for you first, and they can post jobs free.', action: { label: 'Import your members', step: 'partners', href: `${t.setupHref}?step=partners` } })
  }
  if (t.state.steps.rules?.status === 'done' && t.state.rules.whoPosts === 'members') {
    const d = {
      subject: `Post your jobs free with ${t.orgName}`,
      body: `Hello,\n\nAs a member, you can now post your open jobs free with ${t.orgName}. They go in front of people looking for work in our region, and people we are recruiting to ${t.homeCity}.\n\nSign in to post here: ${t.publicUrl}\n\nThank you,`,
    }
    out.push({ key: 'tell_members', kind: 'tell_members', title: 'Tell members they can post jobs free', why: 'You chose member companies as the ones who post. A short note from you gets the first jobs in.', action: { label: 'Open the draft', href: mailto(d) }, draft: d, doneOnClick: true })
  }
  for (const e of t.state.region.flaggedEmployers) {
    const d = {
      subject: `Your jobs in front of people moving to ${t.homeCity}`,
      body: `Hello,\n\n${t.orgName} is bringing professionals to the ${t.homeCity} region, and ${e}'s jobs are not in front of them yet. Could you post your open roles with us, or send me the link to your careers site? It is free.\n\nThank you,`,
    }
    out.push({ key: `ask_employer:${e.toLowerCase()}`, kind: 'ask_employer', title: `Ask ${e} to post its jobs`, why: 'You flagged it as a large employer whose jobs are missing.', action: { label: 'Open the draft', href: mailto(d) }, draft: d, doneOnClick: true })
  }
  for (const c of t.state.campaigns) {
    const link = t.campaignLinks[c.id]
    if (!link) continue
    const market = t.marketNames[c.cbsa] ?? 'this market'
    const d = { subject: `Campaign link for ${market}`, body: `Here is the tracked link for our ${market} campaign. Please use it as the ad's destination so every visit is counted:\n\n${link}\n\nHeadline: ${c.headline}` }
    out.push({ key: `share_campaign:${c.id}`, kind: 'share_campaign', title: `Share the ${market} campaign link with your ad team`, why: 'Every visit through this link is counted for this market.', action: { label: 'Open the draft', href: mailto(d) }, draft: d, doneOnClick: true })
  }
  return out
}

/** A to-do something that happened made (a layoff to reach, a relocator to help): it leaves once the work is done there. */
export interface EventTodo { key: string; source: 'layoff' | 'relocator' | 'newcomer_link'; title: string; why: string; href: string }

/** enabledFeatures.setupDismissed: the to-do keys she dismissed. */
export function readDismissed(enabledFeatures: unknown): string[] {
  const v = (enabledFeatures as { setupDismissed?: unknown } | null)?.setupDismissed
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 200)))].slice(0, 500) : []
}

/** The list she sees, and the ones she dismissed (for "Show dismissed"). A clicked draft is done. */
export function splitTodos(all: Todo[], dismissed: string[], state: Pick<ProgramState, 'todos'>): { open: Todo[]; dismissed: Todo[] } {
  const live = all.filter((t) => state.todos[t.key]?.state !== 'done')
  const d = new Set(dismissed)
  return { open: live.filter((t) => !d.has(t.key)), dismissed: live.filter((t) => d.has(t.key)) }
}

/** "5 of 9 parts of your program are on." */
export function progressLine(steps: Pick<SetupStep, 'key' | 'done'>[]): { on: number; total: number; line: string } {
  const on = activeModules(steps).length
  return { on, total: MODULES.length, line: `${on} of ${MODULES.length} parts of your program are on` }
}

/** The demo's pre-filled program and send lists, so it can be shown without a login (a demo saves nothing). */
export function demoProgram(now: Date, opts: { counties: string[]; markets: string[] }): { state: ProgramState; markets: { cbsa: string; tracks: TrackKey[] }[]; drafts: SetupDrafts } {
  const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000).toISOString()
  const done = (d: number): StepState => ({ status: 'done', at: at(d) })
  return {
    state: {
      v: 1,
      steps: { org: done(6), region: done(5), campaign: done(4), rules: done(4) },
      region: { counties: opts.counties, jobKinds: ['11', '13', '15', '29'], flaggedEmployers: ['Brown-Forman', 'Papa John’s'] },
      campaigns: opts.markets.slice(0, 1).map((cbsa) => ({ id: 'pb-demo-1', cbsa, headline: 'Your next job is in Louisville. Lower costs, real openings.', createdAt: at(4) })),
      rules: DEFAULT_RULES,
      startedAt: at(3),
      todos: {},
    },
    markets: opts.markets.slice(0, MAX_TRACKED_MARKETS).map((cbsa, i) => ({ cbsa, tracks: i === 0 ? ['layoffs', 'jobs', 'pay', 'incentives'] : [...DEFAULT_TRACKS] })),
    drafts: {
      staff: { text: 'name,email,access\nSample teammate,teammate@example.com,Colleague (full)\nSample business lead,business@example.com,Rapid response team', option: 'colleague_full', rows: 2, at: at(6) },
      partners: { text: 'organization,type\nKentuckianaWorks,Workforce board\nJefferson Community and Technical College,College\nSouthern Indiana chamber,Chamber', option: 'county_partner', rows: 3, at: at(3) },
    },
  }
}

/**
 * The tracked link of a campaign: the landing page, with the market it is for, the campaign id (counted on each visit) and the
 * organization (for her headline). Null when no landing page exists for that market yet (see campaignPages in the data file).
 */
export function campaignHref(pages: { page: string | null; markets: Record<string, string> | null }, slug: string, c: Pick<Campaign, 'id' | 'cbsa'>): string | null {
  // markets null: the page takes any metro by its code.
  const key = pages.markets ? pages.markets[c.cbsa] : /^\d{5}$/.test(c.cbsa) ? c.cbsa : undefined
  if (!pages.page || !key) return null
  const q = new URLSearchParams({ utm_source: key, utm_medium: 'campaign', utm_campaign: c.id, market: key, pb: slug })
  return `${pages.page}?${q.toString()}#landing`
}

/** A short random id for a queued item or a campaign (client or server). */
export const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`
