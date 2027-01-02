import 'server-only'
import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { gmailComposeHref } from '@/lib/email/gmail-compose-href'
import { formatDisplayName } from '@/lib/format-name'
import { isKnownBulkSenderAddress } from '@/lib/email-tracking/ats-patterns'
import { isInterview } from '@/lib/weekly-coach/upcoming'
import { orgNamesMatch } from '@/lib/text/org-name-match'
import { isSuppressed, loadSuppression, looksLikeNonWorkSender } from '@/lib/network/suppressed-senders'

// How far back a meeting/inbound email still counts as "needs a follow-up"
// — older than this and surfacing it would read as nagging about something
// too stale to act on naturally.
const MEETING_LOOKBACK_DAYS = 21
const INBOUND_LOOKBACK_DAYS = 14
// A message you sent to a known contact that's gone unanswered this long
// earns its own nudge — long enough that silence is a real signal, not just
// someone being slow to check email.
const OUTBOUND_LOOKBACK_DAYS = 7
// A freshly-landed interview is worth prepping for regardless of whether
// any email/calendar signal exists yet — same window as the inbound-email
// lookback, since after this it reads as stale nagging rather than a timely
// nudge.
const INTERVIEW_LOOKBACK_DAYS = 14
// Email rows are only read this far back. Every signal above looks at most 21
// days back (a meeting's thank-you check needs mail sent after it), and an
// unanswered message older than a month is stale nagging. Loading the whole
// history ran production out of memory on accounts with years of synced mail,
// which took the dashboard down for them.
const EMAIL_HISTORY_DAYS = 30
const EMAIL_HISTORY_MAX_ROWS = 2000

// trackedEmailActivity.fromAddress stores the raw RFC 5322 header value
// (sync-gmail.ts writes `from`/`to` straight from the parsed message), which
// is frequently `"Justin Kulla" <justin@example.com>`, not a bare email —
// left unparsed, that string became both an ugly list-row title AND a dead
// lookup key (contactNameByEmail is keyed on plain emails from
// SupportNetworkContact, so it could never match). Extracting the address
// here fixes both: real contact-name matches start working, and anything
// still unmatched falls back to a clean parsed name instead of raw header
// soup.
export function parseAddress(raw: string): {
  name: string | null
  email: string
} {
  const match = raw.match(/^"?([^"<]*)"?\s*<([^>]+)>\s*$/)
  if (match) {
    const name = match[1].trim().replace(/^['"]|['"]$/g, '')
    return { name: name || null, email: match[2].trim().toLowerCase() }
  }
  return { name: null, email: raw.trim().toLowerCase() }
}

// Calendar auto-replies ("Accepted: Coffee chat") land in the inbox as inbound
// mail from a contact, but there's nothing to answer — never a follow-up.
const CALENDAR_RESPONSE_SUBJECT =
  /^\s*(re:\s*)*(accepted|declined|tentatively accepted|tentative|invitation|updated invitation|canceled event|cancelled event)\s*:/i

// Mass mail from a saved contact or a recruiter list — a newsletter isn't
// someone waiting on you.
const BULK_SUBJECT =
  /\b(newsletter|digest|unsubscribe|view in browser|weekly update|monthly update|webinar|new deals for you)\b/i

export function isBulkSubject(subject: string | null | undefined): boolean {
  return !!subject && BULK_SUBJECT.test(subject)
}

export function isCalendarResponseSubject(subject: string | null | undefined): boolean {
  return !!subject && CALENDAR_RESPONSE_SUBJECT.test(subject)
}

export interface NeedsFollowUpItem {
  kind: 'meeting' | 'inbound-email' | 'unanswered-outbound' | 'interview'
  sourceId: string
  contactName: string
  // Synthetic (`job:${jobPostingId}`) for 'interview' items, which have no
  // real counterpart address — this field is only ever used as a dedup key
  // and to build gmailHref, never displayed.
  contactEmail: string
  // Set only when this signal matches a real SupportNetworkContact row (by
  // email) — links to their profile page. Null for a cold/unmatched sender
  // (e.g. a recruiter who's emailed but was never added to the network) and
  // always null for 'interview' items.
  contactId: string | null
  date: Date
  subject: string
  gmailHref: string
  // Best-effort match against a connected calendar's INTERVIEW-type events
  // (see buildInterviewItems) — set only for 'interview' items where a
  // scheduled time was actually found, so the card can say when it really
  // is rather than just when the candidate said they landed it.
  scheduledTime?: Date
  // Only for 'meeting' items: the calendar classifier's guess. An INTERVIEW guess is
  // keyword-based and can't tell a job interview from a school or press one.
  eventType?: string
}

// Best-effort match: a landed interview has no real foreign key to a
// calendar event, so this looks for an INTERVIEW-type TrackedCalendarEvent
// whose title mentions the job's company name. Not exhaustive — an event
// titled just "Interview" with no company name won't match — but it's the
// only signal available without asking the candidate to link them by hand.
function findScheduledInterviewTime(
  posting: { companyName: string | null },
  events: { eventType: string; title: string | null; startTime: Date }[]
): Date | null {
  if (!posting.companyName) return null
  const needle = posting.companyName.toLowerCase()
  const match = events.find((e) => e.eventType === 'INTERVIEW' && e.title?.toLowerCase().includes(needle))
  return match?.startTime ?? null
}

function buildInterviewItems(
  landedInterviews: {
    id: string
    title: string | null
    companyName: string | null
    interviewLandedAt: Date | null
  }[],
  calendarEvents: {
    eventType: string
    title: string | null
    startTime: Date
  }[]
): NeedsFollowUpItem[] {
  return landedInterviews.map((posting) => {
    const label = [posting.title, posting.companyName].filter(Boolean).join(' at ') || 'Your interview'
    return {
      kind: 'interview' as const,
      sourceId: posting.id,
      contactName: label,
      contactEmail: `job:${posting.id}`,
      contactId: null,
      date: posting.interviewLandedAt!,
      subject: label,
      gmailHref: '/dashboard/interview-prep',
      scheduledTime: findScheduledInterviewTime(posting, calendarEvents) ?? undefined,
    }
  })
}

// Four real, verifiable "you owe someone (or yourself) something" signals,
// joined without a new attendee table: a tracked calendar meeting
// (NETWORKING_CALL/INTERVIEW) whose counterpart hasn't received a detected
// thank-you/follow-up email since; an inbound email — from a recruiter/
// hiring-manager/coach signal OR from anyone already in the candidate's own
// contact list — that hasn't been replied to; an outbound email to a known
// contact that has gone unanswered for a week (silence after reaching out is
// its own real signal, not just someone being slow to check email); and a
// job the candidate marked as having landed an interview for, not yet
// declined or offered, still worth prepping for. This is what a starred
// priority contact falls into once the candidate actually reaches out to
// them — see toggleContactPriority, which stops surfacing them as
// "priority" the moment an outreach is logged, since from then on this list
// is where they belong instead. Deliberately read-only/informational — this
// list never awards points itself; the points still only come from Gmail/
// Calendar actually detecting the real thank-you/follow-up/reply (see
// AUTO_DETECTED_ACTION_TYPES) once the candidate acts on it.
// cache(): the dashboard layout's nav badge and the page itself both call this for the
// same candidate in the same request; it was running (and loading the candidate's whole
// email-activity history) twice per page view.
export const getNeedsFollowUpList = cache(async function getNeedsFollowUpList(candidateId: string): Promise<NeedsFollowUpItem[]> {
  const [calendarConnection, emailConnection] = await Promise.all([
    prisma.calendarConnection.findUnique({ where: { candidateId } }),
    prisma.emailConnection.findUnique({ where: { candidateId } }),
  ])

  const now = Date.now()
  const meetingCutoff = new Date(now - MEETING_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)
  const inboundCutoff = new Date(now - INBOUND_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)
  const outboundCutoff = new Date(now - OUTBOUND_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)
  const interviewCutoff = new Date(now - INTERVIEW_LOOKBACK_DAYS * 24 * 60 * 60 * 1000)

  // Doesn't depend on either connection — a candidate who marked an
  // interview should see the prep nudge even if they've never connected
  // Gmail or Calendar.
  const landedInterviews = await prisma.jobPosting.findMany({
    where: {
      candidateId,
      interviewLandedAt: { not: null, gte: interviewCutoff },
      declinedAt: null,
      offerReceivedAt: null,
    },
    orderBy: { interviewLandedAt: 'desc' },
    select: {
      id: true,
      title: true,
      companyName: true,
      interviewLandedAt: true,
    },
  })

  if (!calendarConnection && !emailConnection) {
    return buildInterviewItems(landedInterviews, []).slice(0, 10)
  }
  // Interviews still ahead on the calendar: ones the member confirmed, or that name a company they applied to (weekly-coach/upcoming.ts).
  const ahead =
    calendarConnection && !calendarConnection.disconnectedAt
      ? (
          await prisma.upcomingCalendarEvent.findMany({
            where: { candidateId, startTime: { gte: new Date(now) } },
            orderBy: { startTime: 'asc' },
            take: 20,
            select: { id: true, title: true, startTime: true, eventType: true, confidence: true, companyName: true, counterpartName: true, answer: true },
          })
        ).filter(isInterview)
      : []

  const [meetings, emailActivities, contacts, suppression] = await Promise.all([
    calendarConnection && !calendarConnection.disconnectedAt
      ? prisma.trackedCalendarEvent.findMany({
          where: {
            candidateId,
            eventType: { in: ['NETWORKING_CALL', 'INTERVIEW'] },
            confidence: 'high',
            counterpartEmail: { not: null },
            startTime: { gte: meetingCutoff },
            dismissedAt: null,
          },
          orderBy: { startTime: 'desc' },
        })
      : Promise.resolve([]),
    emailConnection && !emailConnection.disconnectedAt
      ? prisma.trackedEmailActivity.findMany({
          where: {
            candidateId,
            dismissedAt: null,
            detectedAt: { gte: new Date(now - EMAIL_HISTORY_DAYS * 24 * 60 * 60 * 1000) },
          },
          orderBy: { detectedAt: 'desc' },
          take: EMAIL_HISTORY_MAX_ROWS,
          select: {
            id: true,
            direction: true,
            fromAddress: true,
            subject: true,
            isRecruiterContact: true,
            detectedAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.supportNetworkContact.findMany({
      where: { candidateId, email: { not: null } },
      select: { id: true, name: true, email: true },
    }),
    loadSuppression(candidateId),
  ])
  // Flagged family/school/spam senders and obviously automated mail are never
  // someone waiting on the candidate. A sender who is a saved contact is the
  // candidate's own call, so only the explicit flag overrides that.
  const isNotJobRelated = (address: string) =>
    isSuppressed(suppression, address) || (looksLikeNonWorkSender(address) && !contactEmailSet.has(address.toLowerCase()))

  // One they marked takes its time from the calendar; one only on the calendar gets its own line.
  const timeOf = (company: string | null) => (company ? ahead.find((e) => e.companyName && orgNamesMatch(e.companyName, company)) : undefined)
  const marked = buildInterviewItems(landedInterviews, meetings).map((item, i) => ({ ...item, scheduledTime: timeOf(landedInterviews[i].companyName)?.startTime ?? item.scheduledTime }))
  const markedCompanies = landedInterviews.map((l) => l.companyName).filter((c): c is string => !!c)
  const interviewItems: NeedsFollowUpItem[] = [
    ...marked,
    ...ahead
      .filter((e) => !(e.companyName && markedCompanies.some((c) => orgNamesMatch(c, e.companyName!))))
      .map((e) => {
        const label = e.companyName ?? e.counterpartName ?? 'upcoming'
        return {
          kind: 'interview' as const, sourceId: `event:${e.id}`, contactName: label, contactEmail: `event:${e.id}`, contactId: null, date: new Date(now),
          subject: label, gmailHref: '/dashboard/interview-prep', scheduledTime: e.startTime,
        }
      }),
  ]

  const contactEmailSet = new Set(contacts.filter((c) => c.email).map((c) => c.email!.toLowerCase()))
  const contactNameByEmail = new Map(contacts.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c.name]))
  const contactIdByEmail = new Map(contacts.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c.id]))

  // fromAddress is the counterpart's address for BOTH directions — see
  // sync-gmail.ts, which deliberately stores `to` there for OUTBOUND rows.
  // Parsed through parseAddress so this keys on the bare email regardless of
  // whether the stored value is a raw "Name <email>" header or already
  // clean — the inbound side below does the same parse, so both sides of
  // the "already replied?" check land on the same key space.
  const latestOutboundByAddress = new Map<string, Date>()
  for (const activity of emailActivities) {
    if (activity.direction !== 'OUTBOUND' || !activity.fromAddress) continue
    const address = parseAddress(activity.fromAddress).email
    const existing = latestOutboundByAddress.get(address)
    if (!existing || activity.detectedAt > existing) latestOutboundByAddress.set(address, activity.detectedAt)
  }

  // Mirror of the map above for the other direction — "did they reply after
  // I sent?" for the unanswered-outbound branch below.
  const latestInboundByAddress = new Map<string, Date>()
  for (const activity of emailActivities) {
    if (activity.direction !== 'INBOUND' || !activity.fromAddress) continue
    const address = parseAddress(activity.fromAddress).email
    const existing = latestInboundByAddress.get(address)
    if (!existing || activity.detectedAt > existing) latestInboundByAddress.set(address, activity.detectedAt)
  }

  const meetingItems: NeedsFollowUpItem[] = meetings
    .filter((meeting) => {
      const address = meeting.counterpartEmail!.toLowerCase()
      if (isNotJobRelated(address)) return false
      const lastFollowUp = latestOutboundByAddress.get(address)
      return !lastFollowUp || lastFollowUp < meeting.startTime
    })
    .map((meeting) => {
      const address = meeting.counterpartEmail!.toLowerCase()
      const subject = meeting.title || (meeting.eventType === 'INTERVIEW' ? 'Interview' : 'Networking call')
      const rawName = contactNameByEmail.get(address) ?? meeting.counterpartName ?? address
      return {
        kind: 'meeting' as const,
        sourceId: meeting.id,
        contactName: formatDisplayName(rawName),
        contactEmail: address,
        contactId: contactIdByEmail.get(address) ?? null,
        date: meeting.startTime,
        subject,
        gmailHref: gmailComposeHref(address, `Re: Thank you — ${subject}`),
        eventType: meeting.eventType,
      }
    })

  // Recruiter/hiring-manager/coach-flagged senders OR anyone already on the
  // candidate's own contact list — broadened beyond just recruiters so a
  // reply from a regular networking contact (including one the candidate
  // just reached out to) surfaces here too, not only cold recruiter outreach.
  // Excludes known bulk/automated senders (e.g. LinkedIn Job Alerts) even
  // when they happen to match the contact-list OR-condition — a stale
  // contact row from before bulk-sender detection existed shouldn't keep
  // making every future digest from that address read as a real person
  // waiting on a reply.
  const inboundItems: NeedsFollowUpItem[] = emailActivities
    .filter(
      (activity) =>
        activity.direction === 'INBOUND' &&
        activity.fromAddress &&
        activity.detectedAt >= inboundCutoff &&
        !isKnownBulkSenderAddress(activity.fromAddress) &&
        !isCalendarResponseSubject(activity.subject) &&
        !isBulkSubject(activity.subject) &&
        !isNotJobRelated(parseAddress(activity.fromAddress).email) &&
        (activity.isRecruiterContact || contactNameByEmail.has(parseAddress(activity.fromAddress).email))
    )
    .filter((activity) => {
      const address = parseAddress(activity.fromAddress!).email
      const lastReply = latestOutboundByAddress.get(address)
      return !lastReply || lastReply < activity.detectedAt
    })
    .map((activity) => {
      const parsed = parseAddress(activity.fromAddress!)
      const subject = activity.subject || 'their email'
      const rawName = contactNameByEmail.get(parsed.email) ?? parsed.name ?? parsed.email
      return {
        kind: 'inbound-email' as const,
        sourceId: activity.id,
        contactName: formatDisplayName(rawName),
        contactEmail: parsed.email,
        contactId: contactIdByEmail.get(parsed.email) ?? null,
        date: activity.detectedAt,
        subject,
        gmailHref: gmailComposeHref(parsed.email, subject.startsWith('Re:') ? subject : `Re: ${subject}`),
      }
    })

  // A message sent to a known contact that's gone unanswered for a week —
  // scoped to contacts already on the candidate's list (never a cold-outreach
  // or transactional address) so this only ever nudges about real people.
  // This is the other half of the "starred priority contact, once reached
  // out to, belongs here instead" flow described on toggleContactPriority.
  const unansweredOutboundItems: NeedsFollowUpItem[] = emailActivities
    .filter(
      (activity) => activity.direction === 'OUTBOUND' && activity.fromAddress && activity.detectedAt <= outboundCutoff
    )
    .filter((activity) => {
      const address = parseAddress(activity.fromAddress!).email
      if (!contactNameByEmail.has(address) || isSuppressed(suppression, address)) return false
      const reply = latestInboundByAddress.get(address)
      return !reply || reply < activity.detectedAt
    })
    .map((activity) => {
      const address = parseAddress(activity.fromAddress!).email
      const subject = activity.subject || 'your message'
      const rawName = contactNameByEmail.get(address) ?? address
      return {
        kind: 'unanswered-outbound' as const,
        sourceId: activity.id,
        contactName: formatDisplayName(rawName),
        contactEmail: address,
        contactId: contactIdByEmail.get(address) ?? null,
        date: activity.detectedAt,
        subject,
        gmailHref: gmailComposeHref(address, subject.startsWith('Re:') ? subject : `Re: ${subject}`),
      }
    })

  // One row per person — someone who both met with you AND emailed you
  // should only show once, keyed to whichever signal is more recent.
  const seen = new Set<string>()
  const deduped: NeedsFollowUpItem[] = []
  for (const item of [...interviewItems, ...meetingItems, ...inboundItems, ...unansweredOutboundItems].sort(
    (a, b) => b.date.getTime() - a.date.getTime()
  )) {
    if (seen.has(item.contactEmail)) continue
    seen.add(item.contactEmail)
    deduped.push(item)
  }
  return deduped.slice(0, 10)
})
