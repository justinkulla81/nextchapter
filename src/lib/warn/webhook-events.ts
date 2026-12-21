// The webhook event types (owner brief, 2026-12-21): one webhook system, the WARN one (./webhooks.ts), with event types. Same
// signing, test button and turn-off for every event. An organization's webhook sends layoffs (as before) and, if it picks them,
// sign-ups, introduction requests and confirmed moves; a member employer's webhook sends the applicants who flagged an application
// in its own system (src/lib/get-noticed/), for its ATS or Zapier.
//
// Privacy: payloads carry no names unless that person consented to that recipient. Organization events carry an opaque member id,
// never a name or an email. applicant_flagged carries the person's name and a signed Dossier link because they chose to share their
// Dossier with that one company, and the webhook is that company's own.
//
// Pure: no database.

export type WebhookAudience = 'org' | 'employer'
export type WebhookEventKey = 'layoff' | 'member_signed_up' | 'intro_requested' | 'move_confirmed' | 'applicant_flagged'

export interface WebhookEventType {
  key: WebhookEventKey
  audience: WebhookAudience
  /** Sent in X-NextChapter-Event and as "event" in the body. layoff keeps the name existing receivers already check. */
  header: string
  label: string
  /** What one POST carries, in plain words, for the settings screen. */
  sends: string
  /** When it is sent. */
  when: string
  /** The fields of one item in the POST, for the settings screen. */
  fields: string[]
}

export const WEBHOOK_EVENTS: WebhookEventType[] = [
  {
    key: 'layoff',
    audience: 'org',
    header: 'warn.notices.created',
    label: 'Layoff notices',
    sends: 'Each new WARN notice filed for an employer in your region.',
    when: 'Within the hour after we add the notice.',
    fields: ['employer', 'city and county', 'workers affected', 'notice and layoff dates', 'industry', 'the state’s record'],
  },
  {
    key: 'member_signed_up',
    audience: 'org',
    header: 'member.signed_up',
    label: 'Sign-ups',
    sends: 'Someone joined through your organization. No name or email: an id you can look up in your portal.',
    when: 'Within the hour after they join.',
    fields: ['member id', 'joined at'],
  },
  {
    key: 'intro_requested',
    audience: 'org',
    header: 'intro.requested',
    label: 'Introduction requests',
    sends: 'A member employer asked to meet one of your people. The employer’s name, never the person’s.',
    when: 'Within the hour after the request.',
    fields: ['request id', 'employer', 'member id', 'requested at', 'status'],
  },
  {
    key: 'move_confirmed',
    audience: 'org',
    header: 'move.confirmed',
    label: 'Confirmed moves',
    sends: 'A person told us they moved to your region, at an address in your region. No name or address: the county and state.',
    when: 'Within the hour after they answer their check-in.',
    fields: ['check-in id', 'member id', 'county and state', 'answered at'],
  },
  {
    key: 'applicant_flagged',
    audience: 'employer',
    header: 'applicant.flagged',
    label: 'Applicants from the board',
    sends:
      'Someone from the board applied in your own system and asked us to let you know. Their name, the job, the day they applied and a signed link to the Dossier they chose to share with you. Nothing they did not share.',
    when: 'Within the hour after they flag it.',
    fields: ['flag id', 'name', 'job title', 'board job id', 'applied at', 'Dossier link'],
  },
]

export const ORG_EVENTS = WEBHOOK_EVENTS.filter((e) => e.audience === 'org')
export const EMPLOYER_EVENTS = WEBHOOK_EVENTS.filter((e) => e.audience === 'employer')
/** The organization events read from new rows each hour (layoffs have their own read). */
export const POLLED_ORG_EVENTS: WebhookEventKey[] = ['member_signed_up', 'intro_requested', 'move_confirmed']

export const webhookEvent = (key: string) => WEBHOOK_EVENTS.find((e) => e.key === key) ?? null
export const isWebhookEventKey = (v: unknown): v is WebhookEventKey => typeof v === 'string' && WEBHOOK_EVENTS.some((e) => e.key === v)

/** The event types a form asked for, kept to the ones this audience may pick, in catalog order. Empty means none was picked. */
export function cleanEvents(picked: unknown[], audience: WebhookAudience): WebhookEventKey[] {
  const want = new Set(picked.filter(isWebhookEventKey))
  return WEBHOOK_EVENTS.filter((e) => e.audience === audience && want.has(e.key)).map((e) => e.key)
}

/** The events a stored webhook sends; an old row with none stored sends layoffs, as it always did. */
export function storedEvents(events: string[] | null | undefined, audience: WebhookAudience): WebhookEventKey[] {
  const clean = cleanEvents(events ?? [], audience)
  if (clean.length) return clean
  return audience === 'org' ? ['layoff'] : ['applicant_flagged']
}

/** A short list for the settings card: "Layoff notices, Sign-ups". */
export const eventsLabel = (keys: WebhookEventKey[]) => keys.map((k) => webhookEvent(k)?.label ?? k).join(', ')

/** Made-up items for the test POST, one per event type the webhook sends. Fictional people and companies only. */
export function sampleItem(key: WebhookEventKey): Record<string, unknown> {
  const at = '2026-12-21T15:00:00.000Z'
  switch (key) {
    case 'layoff':
      return { sample: true, employer: 'Example Manufacturing Co.', city: 'Louisville', county: 'Jefferson', state: 'KY', workersAffected: 120, noticeDate: '2026-12-18', layoffDate: '2027-02-16' }
    case 'member_signed_up':
      return { sample: true, memberId: 'mem_sample_1', joinedAt: at }
    case 'intro_requested':
      return { sample: true, requestId: 'intro_sample_1', employer: 'Example Health', memberId: 'mem_sample_2', requestedAt: at, status: 'REQUESTED' }
    case 'move_confirmed':
      return { sample: true, checkInId: 'move_sample_1', memberId: 'mem_sample_3', county: 'Jefferson', state: 'KY', answeredAt: at }
    case 'applicant_flagged':
      return { sample: true, flagId: 'flag_sample_1', name: 'Jordan Example', jobTitle: 'Financial analyst', jobId: 'job_sample_1', appliedAt: at, dossierUrl: 'https://launchyournextchapter.com/i/example/flagged/flag_sample_1?s=sample' }
  }
}

/** One POST body for a batch of one event type. */
export function eventBody(key: WebhookEventKey, subscriptionId: string, items: Record<string, unknown>[], now = new Date()): string {
  const e = webhookEvent(key)!
  return JSON.stringify({ event: e.header, type: key, subscriptionId, createdAt: now.toISOString(), count: items.length, items })
}

/** Organization payloads must not carry a name or an email: the guard every org item goes through before it is queued. */
export function stripPersonal<T extends Record<string, unknown>>(item: T): T {
  const out = { ...item }
  for (const k of Object.keys(out)) if (/name|email|phone|address/i.test(k) && k !== 'employer') delete (out as Record<string, unknown>)[k]
  return out
}
