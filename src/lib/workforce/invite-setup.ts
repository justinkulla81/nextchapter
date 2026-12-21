// The short setup an invited person gets on first sign-in (owner, 2026-12-21: "Each invite has a mini wizard/onboarding too"),
// in the same frame as the organization's program builder: a list of steps per kind of invite, two to four of them, every one
// skippable, ending on that person's own to-dos. Pure and client-safe; the reads are in invite-setup-data.ts, the saves in
// src/app/i/[slug]/(portal)/invite-setup-actions.ts.
//
// Where each kind sees it: a staff colleague and a rapid response teammate on the Talent Hub's Home, a partner organization's
// people on "Your partnership", a member employer on its Employer view. Progress is kept on the inviting organization
// (Institution.enabledFeatures.inviteSetup), keyed by who it is for: `user:<id>` for a person's own seat, `partner:<id>` and
// `company:<id>` for an organization (the first person there to finish it finishes it for their colleagues).

export const INVITE_KINDS = ['staff', 'rapid_response', 'partner', 'employer'] as const
export type InviteKind = (typeof INVITE_KINDS)[number]
export const isInviteKind = (v: unknown): v is InviteKind => INVITE_KINDS.includes(v as InviteKind)

export type InviteStepKey =
  | 'role' | 'notify' | 'two_step'
  | 'alerts' | 'start_rapid'
  | 'org' | 'area' | 'people' | 'share'
  | 'company' | 'first_job' | 'relocators' | 'colleagues'

export interface InviteStepDef {
  key: InviteStepKey
  title: string
  /** One plain line: what this is and why it matters to them. */
  why: string
  /** What happens when they finish it. */
  how: string
  /** Shown only when this holds (two-step login only where the organization requires it). */
  when?: (f: InviteFacts) => boolean
  done: (f: InviteFacts, s: InviteSetupState) => boolean
}

/** What the setup reads about the person and their organization. */
export interface InviteFacts {
  mfaRequired: boolean
  mfaVerified: boolean
  /** Layoff notices in the inviting organization's region, last 90 days (null: no region set). */
  regionNotices: number | null
  rapidStarted: number
  partnerNamed: boolean
  partnerColleagues: number
  partnerCommitments: number
  companyProfile: boolean
  companyJobs: number
  /** Open to people moving here (MemberCompanyProfile.considersRelocation). */
  openToRelocators: boolean
  /**
   * The "Open to relocators" pledge from the employer relocation network build, when it is on main. Until then the step reads the
   * profile's own "considers relocation" box (above).
   * TODO(claude/employer-relocation-network): register the pledge here (done = pledged) and point the step's action at it.
   */
  pledgeAvailable: boolean
  companyColleagues: number
}

export const NOTIFY_CHOICES = [
  { key: 'all', label: 'Everything new', note: 'Each new layoff, job and request in your region.' },
  { key: 'mine', label: 'Only what needs me', note: 'What waits for you to act on.' },
  { key: 'weekly', label: 'A weekly summary', note: 'One look a week at what changed.' },
] as const
export type NotifyChoice = (typeof NOTIFY_CHOICES)[number]['key']
export const isNotifyChoice = (v: unknown): v is NotifyChoice => NOTIFY_CHOICES.some((c) => c.key === v)

export interface InviteSetupState {
  kind: InviteKind | null
  steps: Partial<Record<InviteStepKey, { status: 'done' | 'skipped'; at: string }>>
  /** A staff seat's choice of what to be told about. Read by the organization feed and its emails (readNotifyChoice). */
  notify: NotifyChoice | null
  /** A partner's area: county FIPS codes from the inviting organization's region. */
  area: string[]
  startedAt: string | null
  finishedAt: string | null
}

export const EMPTY_INVITE_STATE: InviteSetupState = { kind: null, steps: {}, notify: null, area: [], startedAt: null, finishedAt: null }

const seen = (k: InviteStepKey) => (_f: InviteFacts, s: InviteSetupState) => s.steps[k]?.status === 'done'

export const INVITE_SETUPS: Record<InviteKind, InviteStepDef[]> = {
  staff: [
    { key: 'role', title: 'Your role', why: 'What you will see here and what you can do, in plain words.', how: 'Nothing changes; you know where things are.', done: seen('role') },
    { key: 'notify', title: 'What we tell you about', why: 'Pick how much you hear from the program, so the important things reach you.', how: 'Your feed follows your choice. Change it any time.', done: (_f, s) => !!s.notify },
    { key: 'two_step', title: 'Two-step sign-in', why: 'Your organization asks for a code from an authenticator app when staff sign in.', how: 'Your account is protected even if your password is not.', when: (f) => f.mfaRequired, done: (f) => f.mfaVerified },
  ],
  rapid_response: [
    { key: 'role', title: 'Your role', why: 'What you will see here and what you can do, in plain words.', how: 'Nothing changes; you know where things are.', done: seen('role') },
    { key: 'alerts', title: 'Your layoff alerts', why: 'Every WARN notice filed in your region lands on your Home the day we read it.', how: 'You see the newest ones first, with the company and the number of workers.', done: seen('alerts') },
    { key: 'start_rapid', title: 'Start a rapid response', why: 'A rapid response page gives a company’s laid-off people a place to sign up for help the same week.', how: 'Pick a layoff, write the welcome, and share the sign-up page with the company.', done: (f) => f.rapidStarted > 0 },
  ],
  partner: [
    { key: 'org', title: 'Your organization', why: 'Your name as people will see it. We filled in what we know.', how: 'Your partner page shows it.', done: (f, s) => f.partnerNamed || s.steps.org?.status === 'done' },
    { key: 'area', title: 'Your area', why: 'Where you work, so what is shared with you is about your counties.', how: 'Your page says where you serve.', done: (_f, s) => s.area.length > 0 },
    { key: 'people', title: 'Your people', why: 'Invite the colleagues who should see this too. Each gets their own sign-in.', how: 'Each person you add gets a sign-in link by email.', done: (f) => f.partnerColleagues > 0 },
    { key: 'share', title: 'What you share', why: 'Tell the organization that invited you how you will take part.', how: 'It shows on their partner screen, so they know what to ask you for.', done: (f) => f.partnerCommitments > 0 },
  ],
  employer: [
    { key: 'company', title: 'Your company profile', why: 'What people see about you on your employer page: what you do and why work here.', how: 'Your page shows it once you publish it.', done: (f) => f.companyProfile },
    { key: 'first_job', title: 'Post your first job', why: 'Your jobs go to the people this program serves. You can also connect your career site.', how: 'The organization approves each job before it shows.', done: (f) => f.companyJobs > 0 },
    { key: 'relocators', title: 'Open to people moving here', why: 'Say you will consider good people who live somewhere else today and want to move here.', how: 'Your page says so, and people moving here find you first.', done: (f) => f.openToRelocators },
    { key: 'colleagues', title: 'Invite your hiring colleagues', why: 'Add the people who hire with you, so they see the candidates and the jobs too.', how: 'Each gets a sign-in link by email.', done: (f) => f.companyColleagues > 0 },
  ],
}

export interface InviteStep extends Omit<InviteStepDef, 'done' | 'when'> {
  done: boolean
  skipped: boolean
}

/** The steps this person sees, with done and skipped worked out. */
export function inviteSteps(kind: InviteKind, f: InviteFacts, s: InviteSetupState): InviteStep[] {
  return INVITE_SETUPS[kind]
    .filter((d) => !d.when || d.when(f))
    .map(({ done, when: _when, ...d }) => {
      const isDone = done(f, s)
      return { ...d, done: isDone, skipped: !isDone && s.steps[d.key]?.status === 'skipped' }
    })
}

/** The first step not done or skipped; null when every step is through. */
export function nextInviteStep(steps: InviteStep[]): InviteStep | null {
  return steps.find((x) => !x.done && !x.skipped) ?? null
}

/** Finished: they saw every step through (done or skipped), or pressed finish. */
export const inviteFinished = (steps: InviteStep[], s: InviteSetupState) => !!s.finishedAt || steps.every((x) => x.done || x.skipped)

/** Who a setup is kept for in enabledFeatures.inviteSetup. */
export function inviteWho(kind: InviteKind, ids: { userId?: string | null; partnerId?: string | null; companyId?: string | null }): string | null {
  if (kind === 'partner') return ids.partnerId ? `partner:${ids.partnerId}` : null
  if (kind === 'employer') return ids.companyId ? `company:${ids.companyId}` : null
  return ids.userId ? `user:${ids.userId}` : null
}

const iso = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
const STEP_KEYS = new Set<string>(Object.values(INVITE_SETUPS).flat().map((d) => d.key))

/** One person's (or organization's) setup state; anything malformed reads as not started. */
export function readInviteSetup(enabledFeatures: unknown, who: string | null): InviteSetupState {
  if (!who) return EMPTY_INVITE_STATE
  const all = (enabledFeatures as { inviteSetup?: unknown } | null)?.inviteSetup
  const raw = all && typeof all === 'object' && !Array.isArray(all) ? (all as Record<string, unknown>)[who] : null
  if (!raw || typeof raw !== 'object') return EMPTY_INVITE_STATE
  const o = raw as Record<string, unknown>
  const steps: InviteSetupState['steps'] = {}
  if (o.steps && typeof o.steps === 'object') {
    for (const [k, v] of Object.entries(o.steps as Record<string, unknown>)) {
      const st = v as { status?: unknown; at?: unknown } | null
      if (STEP_KEYS.has(k) && st && (st.status === 'done' || st.status === 'skipped') && iso(st.at)) steps[k as InviteStepKey] = { status: st.status, at: st.at as string }
    }
  }
  return {
    kind: isInviteKind(o.kind) ? o.kind : null,
    steps,
    notify: isNotifyChoice(o.notify) ? o.notify : null,
    area: Array.isArray(o.area) ? o.area.filter((x): x is string => typeof x === 'string' && /^\d{5}$/.test(x)).slice(0, 60) : [],
    startedAt: iso(o.startedAt),
    finishedAt: iso(o.finishedAt),
  }
}

/** A staff seat's notification choice, for the organization feed and its emails. Null: not chosen (use the default). */
export const readNotifyChoice = (enabledFeatures: unknown, userId: string): NotifyChoice | null => readInviteSetup(enabledFeatures, `user:${userId}`).notify

export interface InviteTodo {
  key: string
  title: string
  why: string
  /** Open a step of this setup again, or go somewhere. */
  step?: InviteStepKey
  href?: string
  cta: string
}

/**
 * The person's own to-dos at the end of the setup: each step not done (skipped ones too), then what their role does every week.
 * `hrefs` are the pages their role works in.
 */
export function inviteTodos(kind: InviteKind, steps: InviteStep[], hrefs: { home: string; layoffs?: string; jobs?: string; partner?: string; employerPage?: string }): InviteTodo[] {
  const out: InviteTodo[] = steps.filter((x) => !x.done).map((x) => ({ key: `step:${x.key}`, title: x.title, why: x.why, step: x.key, cta: x.skipped ? 'Do it now' : 'Finish it' }))
  if (kind === 'rapid_response' && hrefs.layoffs) out.push({ key: 'layoffs', title: 'Look at this week’s layoff notices', why: 'Each one is a company to call about rapid response.', href: hrefs.layoffs, cta: 'See the notices' })
  if (kind === 'staff' && hrefs.jobs) out.push({ key: 'jobs', title: 'Look at the jobs waiting for review', why: 'Employers’ jobs show to your people once someone approves them.', href: hrefs.jobs, cta: 'Review jobs' })
  if (kind === 'partner' && hrefs.partner) out.push({ key: 'shared', title: 'See what is shared with you', why: 'Jobs, layoffs and numbers for the region, from the organization that invited you.', href: hrefs.partner, cta: 'Open it' })
  if (kind === 'employer' && hrefs.employerPage) out.push({ key: 'page', title: 'Keep your jobs current', why: 'A job still open after 14 days asks you to confirm it, so people only see real openings.', href: hrefs.employerPage, cta: 'Open your jobs' })
  return out
}

/** The line the inviting organization's feed shows when a setup finishes. */
export function finishedLine(kind: InviteKind, name: string): string {
  return kind === 'partner' || kind === 'employer' ? `${name} finished setup` : `${name} finished their setup`
}

/** The inviting organization's feed item when an invited person finishes setup: one per invite setup (`who` is inviteWho's key). */
export function inviteFinishedItem(kind: InviteKind, name: string, who: string) {
  const href = kind === 'partner' ? '/partner-hub/partners' : kind === 'employer' ? '/hub/companies' : '/admin/users'
  const body = kind === 'partner' ? 'Your partner is set up and can work with you now.' : kind === 'employer' ? 'Your member company is set up and can post jobs.' : 'Your colleague is set up and can work in the portal.'
  return { kind: 'invite_setup_finished' as const, title: finishedLine(kind, name), body, href, dedupeKey: `invite_setup_finished:${who}`, meta: { inviteKind: kind } }
}
