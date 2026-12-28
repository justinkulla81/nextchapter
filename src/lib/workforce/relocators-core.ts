// Relocator handoffs, pure parts (no database). A partner (county, college, employer, workforce board, a neighboring chamber) or a
// member employer flags someone they met who is moving to the region; the organization works the list: match to open jobs, nudge a
// member employer with a short intro it sends itself, or hand the person to a partner. Statuses are plain text, validated here.
//
// Privacy: what the flagger typed is held as typed until the person joins. An intro to an employer or a handoff to a partner names the
// person only when they joined and chose to share their profile with employers; otherwise it describes them ("a finance manager moving
// from Dallas in about 3 months").

export const RELOCATOR_STATUSES = [
  { key: 'NEW', label: 'New' },
  { key: 'MATCHED', label: 'Matched to jobs' },
  { key: 'INTRODUCED', label: 'Introduced' },
  { key: 'INTERVIEWING', label: 'Interviewing' },
  { key: 'HIRED', label: 'Hired' },
  { key: 'MOVED', label: 'Moved here' },
  { key: 'CLOSED', label: 'Closed' },
] as const
export type RelocatorStatus = (typeof RELOCATOR_STATUSES)[number]['key']
export const relocatorStatusLabel = (k: string) => RELOCATOR_STATUSES.find((s) => s.key === k)?.label ?? k
export const isRelocatorStatus = (k: string): k is RelocatorStatus => RELOCATOR_STATUSES.some((s) => s.key === k)
/** Still being worked: shows on the to-do list. */
export const OPEN_STATUSES: RelocatorStatus[] = ['NEW', 'MATCHED', 'INTRODUCED', 'INTERVIEWING']
const RANK: Record<string, number> = Object.fromEntries(RELOCATOR_STATUSES.map((s, i) => [s.key, i]))

/** A status only moves forward on its own (matching never pulls an introduced person back to "matched"). */
export function advance(current: string, to: RelocatorStatus): string {
  if (current === 'CLOSED' || current === 'HIRED' || current === 'MOVED') return current
  return (RANK[to] ?? 0) > (RANK[current] ?? 0) ? to : current
}

export type FlagSource = 'PARTNER' | 'EMPLOYER' | 'STAFF'

export type RelocatorInput = {
  name: string
  email: string | null
  profileUrl: string | null
  field: string | null
  movingFrom: string | null
  timing: string | null
  note: string | null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A NextChapter profile link, or a LinkedIn profile: the two links a flagger would have. Anything else is refused. */
export function cleanProfileUrl(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  const full = /^https?:\/\//i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(full)
    const host = u.hostname.toLowerCase()
    if (host === 'launchyournextchapter.com' || host.endsWith('.launchyournextchapter.com') || host === 'linkedin.com' || host.endsWith('.linkedin.com')) return `https://${host}${u.pathname}`.replace(/\/$/, '')
  } catch {
    return null
  }
  return null
}

export function validateRelocator(f: { get: (k: string) => string | null }): { error: string } | { value: RelocatorInput } {
  const s = (k: string, max: number) => (f.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const name = s('name', 120)
  if (!name) return { error: 'Add their name, as they gave it to you.' }
  const email = s('email', 200).toLowerCase() || null
  if (email && !EMAIL.test(email)) return { error: 'That email does not look right. Fix it, or leave it blank and add a profile link.' }
  const rawUrl = s('profileUrl', 300)
  const profileUrl = rawUrl ? cleanProfileUrl(rawUrl) : null
  if (rawUrl && !profileUrl) return { error: 'The link must be their NextChapter or LinkedIn profile.' }
  if (!email && !profileUrl) return { error: 'Add an email or a link to their profile, so someone can reach them.' }
  return { value: { name, email, profileUrl, field: s('field', 120) || null, movingFrom: s('movingFrom', 120) || null, timing: s('timing', 80) || null, note: (f.get('note') ?? '').trim().slice(0, 1000) || null } }
}

/** "a finance manager moving from Dallas in about 3 months": the person without their name. */
export function describeRelocator(r: { field: string | null; movingFrom: string | null; timing: string | null }): string {
  const field = r.field?.trim()
  const who = field ? `${/^[aeiou]/i.test(field) ? 'an' : 'a'} ${field.charAt(0).toLowerCase()}${field.slice(1)}` : 'a professional'
  const from = r.movingFrom?.trim() ? ` moving from ${r.movingFrom.trim()}` : ' moving to the region'
  const when = r.timing?.trim() ? ` (${r.timing.trim()})` : ''
  return `${who}${from}${when}`
}

/** The organization's feed item when a partner or employer flags someone: who flagged them and the person without their name. */
export function relocatorFeedItem(r: { id: string; sourceName: string | null; field: string | null; movingFrom: string | null; timing?: string | null }) {
  const d = describeRelocator({ field: r.field, movingFrom: r.movingFrom, timing: r.timing ?? null })
  return {
    requestId: r.id,
    title: `${r.sourceName ?? 'A partner'} flagged someone moving to the region`,
    body: `${d.charAt(0).toUpperCase()}${d.slice(1)}. Match them to open jobs or introduce them to an employer.`,
    href: `/talent/relocators#relocator-${r.id}`,
  }
}

// ── Matching to open jobs ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Words that say a level or a generic role, not the work: they never make a match on their own. */
const GENERIC = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'manager', 'director', 'head', 'chief', 'vp', 'vice', 'president', 'associate', 'assistant', 'specialist', 'coordinator', 'analyst', 'principal', 'staff', 'officer', 'i', 'ii', 'iii', 'iv', 'and', 'of', 'the', 'for', 'in', 'a', 'an', 'to', 'with', 'remote', 'hybrid', 'professional', 'executive', 'team', 'member'])
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 || /\d/.test(w))
const stem = (w: string) => (w.length > 5 ? w.slice(0, 5) : w)
const same = (a: string, b: string) => stem(a) === stem(b)

export type MatchJob = { id: string; title: string; companyName: string; url: string | null; location: string | null }
export type JobMatch = MatchJob & { score: number; member: boolean }

/**
 * The open jobs that fit the person's field, best first: share of the field's words in the title (finance ~ financial, manag ~
 * management), and a nudge up for a member company's job (that is who the organization can introduce them to). A title that only
 * shares a level word ("manager") is not a match.
 */
export function matchJobs(field: string | null, jobs: MatchJob[], memberCompanies: string[], limit = 5): JobMatch[] {
  const fieldWords = words(field ?? '')
  const core = fieldWords.filter((w) => !GENERIC.has(w))
  if (!core.length) return []
  const members = new Set(memberCompanies.map((n) => n.trim().toLowerCase()))
  const out: JobMatch[] = []
  const seen = new Set<string>()
  for (const j of jobs) {
    const t = words(j.title)
    const coreHits = core.filter((w) => t.some((x) => same(w, x))).length
    if (!coreHits) continue
    const allHits = fieldWords.filter((w) => t.some((x) => same(w, x))).length
    const member = members.has(j.companyName.trim().toLowerCase())
    const key = `${j.title.toLowerCase()}|${j.companyName.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...j, member, score: Math.round((allHits / fieldWords.length + (member ? 0.25 : 0)) * 100) / 100 })
  }
  return out.sort((a, b) => b.score - a.score || Number(b.member) - Number(a.member) || a.title.localeCompare(b.title)).slice(0, limit)
}

/** Stored matches, read defensively from JSON. */
export function readMatches(v: unknown): JobMatch[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    if (typeof o.id !== 'string' || typeof o.title !== 'string' || typeof o.companyName !== 'string') return []
    return [{ id: o.id, title: o.title, companyName: o.companyName, url: typeof o.url === 'string' ? o.url : null, location: typeof o.location === 'string' ? o.location : null, score: typeof o.score === 'number' ? o.score : 0, member: o.member === true }]
  })
}

// ── What the organization sends (it sends it; NextChapter sends nothing) ───────────────────────────────────────────────────

export type Draft = { to: string | null; subject: string; body: string }

/** The short intro to a member employer. Named only when the person joined and chose to share their profile with employers. */
export function introDraft(args: { org: string; company: string; to: string | null; person: { name: string; field: string | null; movingFrom: string | null; timing: string | null }; named: boolean; job: { title: string } | null; sender: string | null }): Draft {
  const who = describeRelocator(args.person)
  const lead = args.named ? `${args.person.name}, ${who},` : `${who.charAt(0).toUpperCase()}${who.slice(1)}`
  const fit = args.job ? ` fits your ${args.job.title} role` : ' could be a fit for your team'
  const body = [
    `Hi ${args.company} team,`,
    '',
    `${lead}${fit}. They are relocating to the region and we are helping them land here.`,
    args.named ? 'They have agreed to share their profile with employers in our network.' : 'If you would like to talk, reply and we will ask them and put you in touch.',
    '',
    'Worth a short call?',
    '',
    args.sender ? `${args.sender}\n${args.org}` : args.org,
  ].join('\n')
  const subject = args.job ? `A candidate moving here for your ${args.job.title} role` : `A candidate relocating to the region`
  return { to: args.to, subject, body }
}

/** The note handing a person to a partner (training, a program, a job center). Same naming rule as an intro. */
export function handoffDraft(args: { org: string; partner: string; to: string | null; person: { name: string; field: string | null; movingFrom: string | null; timing: string | null }; named: boolean; ask: string | null }): Draft {
  const who = describeRelocator(args.person)
  const body = [
    `Hi ${args.partner} team,`,
    '',
    `We are working with ${args.named ? `${args.person.name}, ${who}` : who}.`,
    args.ask ? args.ask : 'We think you can help them get started here.',
    args.named ? '' : 'Reply and we will put you in touch.',
    '',
    'You can see it in your Partner Hub too.',
    '',
    args.org,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n')
  return { to: args.to, subject: `Someone relocating to the region, from ${args.org}`, body }
}

/** The invitation the organization sends a person who is not on NextChapter yet. */
export function inviteDraft(args: { org: string; firstName: string | null; email: string; joinUrl: string; flaggedBy: string | null }): Draft {
  const body = [
    `Hi ${args.firstName || 'there'},`,
    '',
    `${args.flaggedBy ? `${args.flaggedBy} told us` : 'We heard'} you are moving to the region. ${args.org} helps people who relocate here find work: local employers who are hiring, a read on the job market and a plan for your search, free.`,
    '',
    `Join here, with this email address (${args.email}): ${args.joinUrl}`,
    '',
    'You choose what you share, and with whom.',
    '',
    args.org,
  ].join('\n')
  return { to: args.email, subject: `Moving to the region? ${args.org} can help`, body }
}

export const mailtoHref = (d: Draft) => `mailto:${d.to ? encodeURIComponent(d.to) : ''}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`
export const gmailComposeHref = (d: Draft) => `https://mail.google.com/mail/?view=cm&fs=1${d.to ? `&to=${encodeURIComponent(d.to)}` : ''}&su=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`

// ── The activity log on a handoff (JSON, newest last) ──────────────────────────────────────────────────────────────────────

export type LogEntry = { at: string; by: string; kind: 'FLAGGED' | 'MATCHED' | 'NUDGED' | 'HANDED' | 'INVITED' | 'STATUS' | 'ANSWERED'; text: string }
export function readLog(v: unknown): LogEntry[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is LogEntry => !!x && typeof x === 'object' && typeof (x as LogEntry).at === 'string' && typeof (x as LogEntry).text === 'string').slice(-50)
}
export const withLog = (v: unknown, e: LogEntry): LogEntry[] => [...readLog(v), e].slice(-50)

// ── To-dos for the wizard and Home ─────────────────────────────────────────────────────────────────────────────────────────

export type RelocatorTodo = { id: string; title: string; why: string; href: string; status: string; createdAt: Date }

/** What to do next for one open relocator, in a line. Null when nothing is waiting on the organization. */
export function nextStep(r: { status: string; email: string | null; memberId: string | null; invitedAt: Date | null; handedToPartnerId: string | null }): string | null {
  if (r.status === 'NEW') return r.email && !r.memberId && !r.invitedAt ? 'Invite them and match them to open jobs' : 'Match them to open jobs'
  if (r.status === 'MATCHED') return 'Introduce them to an employer'
  if (r.status === 'INTRODUCED') return 'Check in: did the employer reply?'
  if (r.status === 'INTERVIEWING') return 'Check in on their interviews'
  return null
}

export function relocatorTodos(rows: { id: string; name: string; field: string | null; movingFrom: string | null; timing: string | null; status: string; email: string | null; memberId: string | null; invitedAt: Date | null; handedToPartnerId: string | null; sourceName: string | null; createdAt: Date }[], href: (id: string) => string): RelocatorTodo[] {
  return rows.flatMap((r) => {
    const step = nextStep(r)
    if (!step || !OPEN_STATUSES.includes(r.status as RelocatorStatus)) return []
    return [{ id: r.id, title: `${step}: ${r.name}`, why: `${describeRelocator(r).replace(/^./, (c) => c.toUpperCase())}${r.sourceName ? `, flagged by ${r.sourceName}` : ''}.`, href: href(r.id), status: r.status, createdAt: r.createdAt }]
  })
}
