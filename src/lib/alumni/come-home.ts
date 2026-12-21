// "Come home": a college partner's alumni campaign in an economic development organization's talent-attraction program
// (owner brief, 2026-12-21). Alumni of local colleges who left the region know the city and often have family here, so they
// are the organization's best recruits; the college gets proof of its lifelong career promise (the 4 → 40 promise,
// docs/marketing/university-deck-value-proposition.md).
//
// The campaign is one of the organization's campaign links (Institution.enabledFeatures.campaignLinks, edo-reports.ts) with
// `partnerId` set to the college (EcosystemPartner). /i/<org>/c/<key> counts the visit and lands on /i/<org>/come-home?c=<key>.
// The college reaches its alumni at no staff cost: its own newsletter (a drafted copy block), or one invitation per alum from a CSV
// or its NextChapter alumni list. A sign-up is tagged with the college only when the alum says yes on the welcome step
// (journeyDetails.comeHome). Pure and client-safe: the server parts are in come-home-server.ts.

import { linkKey, type CampaignLink } from '@/lib/workforce/edo-reports'
import { reportCount, reportCountText, REPORT_MIN_CELL } from '@/lib/privacy/reporting'
import { isRoleAddress } from '@/lib/email/generic-address'
import { parseCsv } from '@/lib/warn/csv'
import type { RosterRow, RowStatus } from '@/lib/workforce/bulk-invite'
import type { Intent, RelocationIntent } from '@/lib/regions/relocation-intent'

/** The OutreachCampaign.audience of the invitations and sign-up links for one college: how the welcome step knows the source. */
export const inviteAudience = (partnerId: string) => `comehome:${partnerId}`
/** The audience of the one reminder. */
export const reminderAudience = (partnerId: string) => `comehome-reminder:${partnerId}`
export const partnerOfAudience = (audience: string | null | undefined): string | null => {
  const m = /^comehome(?:-reminder)?:([A-Za-z0-9_-]{1,40})$/.exec(audience ?? '')
  return m ? m[1] : null
}

/** Where the campaign lands. */
export const comeHomePath = (orgSlug: string, key: string) => `/i/${orgSlug}/come-home?c=${encodeURIComponent(key)}`
export const COME_HOME_DETAILS_KEY = 'comeHome'

/**
 * The region's relocation answer from a Come home arrival's "Thinking about moving back?" (owner, 2026-12-21). A yes means they
 * lived in the region (at least during college), so livedBefore is yes and the region's anonymous split counts them as a returner,
 * whether or not they let the college count them: that consent governs what the college sees, not the region's counts.
 */
export function comeHomeRelocation(region: string, intent: Intent, at: string): RelocationIntent {
  return { region, intent, timing: null, household: null, livedBefore: intent === 'yes' ? 'yes' : null, source: 'campaign', at }
}

/** The link for a college: "comehome-<college>", made unique against the organization's other links. */
export function comeHomeLinkKey(partnerName: string, taken: ReadonlySet<string>): string {
  const base = `comehome-${linkKey(partnerName)}`.slice(0, 40).replace(/-+$/, '') || 'comehome'
  if (!taken.has(base)) return base
  for (let i = 2; i < 100; i++) {
    const k = `${base.slice(0, 37)}-${i}`
    if (!taken.has(k)) return k
  }
  return `${base.slice(0, 30)}-${Date.now().toString(36).slice(-6)}`
}

export const comeHomeLabel = (partnerName: string) => `Come home: ${partnerName}`.slice(0, 80)

/** The college's campaign link on the organization, if it has one. */
export const comeHomeLinkFor = (links: CampaignLink[], partnerId: string): CampaignLink | null => links.find((l) => l.partnerId === partnerId) ?? null
export const isAlumniLink = (l: Pick<CampaignLink, 'partnerId'>) => !!l.partnerId

// ── What the college sends ───────────────────────────────────────────────

/** The copy block for the college's own alumni newsletter. */
export function newsletterBlock(a: { college: string; region: string; org: string; url: string }): string {
  return `Come home to ${a.region}

${a.college} alumni: ${a.region} is hiring. See the open jobs in your field, what your pay is worth after housing next to where you live now, and the help ${a.org} offers people who move back.

${a.url}`
}

/** The one invitation, sent in the college's name. {{firstName}} and {{link}} are filled per person (sendCampaign). */
export function inviteEmail(a: { college: string; region: string; org: string }, kind: 'invite' | 'reminder' | 'signup'): { subject: string; body: string } {
  if (kind === 'signup')
    return {
      subject: `Your link to come home to ${a.region}`,
      body: `Hi {{firstName}},

You asked about coming home to ${a.region}. This link opens your free NextChapter account with ${a.org}:

{{link}}

${a.org}`,
    }
  if (kind === 'reminder')
    return {
      subject: `${a.college}: your ${a.region} job account is still waiting`,
      body: `Hi {{firstName}},

A reminder from ${a.college}: ${a.org} has a free NextChapter account ready for you, with jobs in ${a.region} that fit your field and what your pay is worth after housing there.

Your personal link: {{link}}

${a.college}`,
    }
  return {
    subject: `${a.college} alumni: thinking of coming home to ${a.region}?`,
    body: `Hi {{firstName}},

${a.college} is working with ${a.org} to help alumni who might like to come back to ${a.region}. ${a.org} has a free NextChapter account ready for you: jobs in ${a.region} that fit your field, what your pay is worth after housing next to where you live now, and the help on offer for people who move back.

Your personal link: {{link}}

What you do there stays yours: ${a.college} and ${a.org} see only what you choose to share.

${a.college}`,
  }
}

/** A reminder goes at most once per person, and only a week or more after their invitation. */
export const REMINDER_AFTER_DAYS = 7
export function reminderDue(invitedAt: Date | null, reminded: boolean, now: Date): boolean {
  return !reminded && !!invitedAt && now.getTime() - invitedAt.getTime() >= REMINDER_AFTER_DAYS * 86_400_000
}

// ── The alumni list ──────────────────────────────────────────────────────

export const MAX_ALUMNI_PER_SEND = 500

export interface AlumniRow extends RosterRow {
  gradYear: number | null
  city: string | null
  state: string | null
}

const EMAIL_EXACT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const EMAIL_IN = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
const key = (h: string) => h.trim().toLowerCase().replace(/[^a-z]/g, '')
const FIELDS: Record<string, string[]> = {
  name: ['name', 'fullname', 'alumname', 'alumni', 'alum'],
  first: ['firstname', 'first', 'givenname', 'preferredname'],
  last: ['lastname', 'last', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'personalemail', 'preferredemail', 'mail'],
  year: ['gradyear', 'graduationyear', 'classyear', 'class', 'year', 'classof'],
  city: ['city', 'currentcity', 'location', 'homecity', 'town', 'citystate'],
  state: ['state', 'st', 'currentstate', 'province'],
}

/** "Chicago, IL" → city and state; a lone state code ("TX") is a state. */
export function splitPlace(city: string, state: string): { city: string | null; state: string | null } {
  let c = city.trim()
  let s = state.trim().toUpperCase()
  const m = /^(.*?)[,\s]+([A-Za-z]{2})$/.exec(c)
  if (!s && m && m[1].trim()) {
    c = m[1].trim()
    s = m[2].toUpperCase()
  } else if (!s && /^[A-Za-z]{2}$/.test(c)) {
    s = c.toUpperCase()
    c = ''
  }
  return { city: c.replace(/,$/, '').slice(0, 80) || null, state: /^[A-Z]{2}$/.test(s) ? s : null }
}

const yearOf = (v: string): number | null => {
  const m = /(19|20)\d{2}/.exec(v)
  const y = m ? Number(m[0]) : null
  return y && y >= 1940 && y <= new Date().getUTCFullYear() + 1 ? y : null
}

/**
 * An alumni list: name, email, graduation year and the city they live in, from a CSV export or text pasted from a spreadsheet.
 * The header row names the columns; a city may carry its state ("Chicago, IL") or have its own column. Whether a row lives
 * outside the region is decided on the server (applyAlumniFacts), from the city's county.
 */
export function parseAlumniList(text: string): AlumniRow[] {
  const clean = text.replace(/^\uFEFF/, '')
  const rows = (clean.includes('\t') && !clean.includes(',') ? clean.split(/\r?\n/).map((l) => l.split('\t')) : parseCsv(clean)).map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
  if (!rows.length) return []
  const head = rows[0].map(key)
  const hasHeader = !rows[0].some((c) => EMAIL_IN.test(c))
  const col = (f: string) => (hasHeader ? head.findIndex((h) => FIELDS[f].includes(h)) : -1)
  const cols = { name: col('name'), first: col('first'), last: col('last'), email: col('email'), year: col('year'), city: col('city'), state: col('state') }
  const body = hasHeader ? rows.slice(1) : rows
  const seen = new Set<string>()
  return body.map((r, i) => {
    const at = (k: keyof typeof cols) => (cols[k] >= 0 ? r[cols[k]] ?? '' : '')
    // Without a header: the cell with an address is the email, then name, year and city in the order they come.
    const emailCell = cols.email >= 0 ? at('email') : r.find((c) => EMAIL_IN.test(c)) ?? ''
    const others = hasHeader ? [] : r.filter((c) => c !== emailCell)
    const email = (emailCell.match(EMAIL_IN)?.[0] ?? '').toLowerCase()
    const first = at('first')
    const last = at('last')
    const name = (at('name') || [first, last].filter(Boolean).join(' ') || others.find((c) => !yearOf(c) || c.length > 4) || '').replace(/\s+/g, ' ').trim()
    const yearCell = hasHeader ? at('year') : others.find((c) => /^\s*(19|20)\d{2}\s*$/.test(c)) ?? ''
    const cityCell = hasHeader ? at('city') : others.filter((c) => c !== name && c !== yearCell).join(', ')
    const place = splitPlace(cityCell, at('state'))
    const parts = name.split(' ')
    const status: RowStatus = !email || !EMAIL_EXACT.test(email) ? 'invalid_email' : seen.has(email) ? 'duplicate' : isRoleAddress(email) ? 'role_mailbox' : !place.state ? 'no_place' : 'ok'
    if (email) seen.add(email)
    const gradYear = yearOf(yearCell)
    return {
      line: i + (hasHeader ? 2 : 1),
      name: name.slice(0, 160) || null,
      firstName: (first || parts[0] || '').slice(0, 80) || null,
      lastName: (last || parts.slice(1).join(' ')).slice(0, 80) || null,
      email: email || r.join(' ').slice(0, 120) || '(blank)',
      // The preview's third column: where they live and their class.
      title: [place.city && place.state ? `${place.city}, ${place.state}` : place.state, gradYear ? `Class of ${gradYear}` : null].filter(Boolean).join(' · ') || null,
      gradYear,
      city: place.city,
      state: place.state,
      status,
    }
  })
}

/** What the server knows about a list: who lives in the region, and the mailing rules' skips. */
export interface AlumniFacts {
  /** true: lives in the region; false: outside; null: cannot tell (a city we cannot place in a county, in one of the region's states). */
  inRegion: (row: Pick<AlumniRow, 'city' | 'state'>) => boolean | null
  suppressed: ReadonlySet<string>
  risky: ReadonlySet<string>
  invited: ReadonlySet<string>
  joined: ReadonlySet<string>
}

/** Keeps only alumni who live outside the region and may be emailed; every other row says why. Pure. */
export function applyAlumniFacts<T extends AlumniRow>(rows: T[], f: AlumniFacts): T[] {
  return rows.map((r) => {
    if (r.status !== 'ok') return r
    const here = f.inRegion(r)
    const status: RowStatus =
      here === true ? 'in_region'
        : here === null ? 'place_unclear'
          : f.suppressed.has(r.email) ? 'suppressed'
            : f.risky.has(r.email) ? 'risky'
              : f.joined.has(r.email) ? 'already_joined'
                : f.invited.has(r.email) ? 'already_invited'
                  : 'ok'
    return status === 'ok' ? r : { ...r, status }
  })
}

// ── What the college sees ────────────────────────────────────────────────

export interface ComeHomeCounts {
  /** Invitations sent (people, not emails). The college's own number, shown as is. */
  invited: number
  /** Alumni who joined and said the college may count them. */
  signedUp: number
  /** Of them, said they moved to the region (mover check-ins). */
  moved: number
  /** Of them, said they took a job in the region (an employer's "No" takes it out). */
  hired: number
}

export interface ComeHomeLine { key: 'signedUp' | 'moved' | 'hired'; label: string; text: string; value: number | null }

/** The three counts the college sees, each under the privacy rule: under 10 prints "Fewer than 10", never the number. */
export function comeHomeLines(c: ComeHomeCounts): ComeHomeLine[] {
  const line = (key: ComeHomeLine['key'], label: string): ComeHomeLine => ({ key, label, text: reportCountText(c[key]), value: reportCount(c[key]) })
  return [line('signedUp', 'Signed up'), line('moved', 'Moved home'), line('hired', 'Hired in the region')]
}

export const COUNT_NOTE = `Counts only, and only alumni who said yes to being counted. Under ${REPORT_MIN_CELL}, a count shows as “Fewer than ${REPORT_MIN_CELL}”.`

/** The upgrade the partner space shows: what the full college product adds. No prices. */
export const COLLEGE_PLAN = {
  headline: 'Keep the promise for every alum, not just the ones coming home',
  points: [
    'A career check-in every year for every alum, at 25, 40 and 55.',
    'A plan and coaching in any job search, and the program for the gap: your own courses first.',
    'Alumni who take each other’s calls, and outcomes you can show families.',
  ],
  why: 'Families choose a college for the four years. NextChapter lets you stand behind the forty.',
  href: 'https://launchyournextchapter.com/higher-education',
  button: 'See the college plan',
} as const
