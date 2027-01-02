import 'server-only'
import { prisma } from '@/lib/prisma'
import { refreshAccessToken } from './google-calendar-oauth'
import { classifyCalendarEvent } from './classify-event'
import { matchRecruiterRoleMention, matchHiringManagerRoleMention, matchCoachRoleMention } from '@/lib/text/recruiter-role'
import { autoCompleteEngagementAction } from '@/lib/weekly/sprint'
import { estimateActionEffort } from '@/lib/weekly/action-effort'
import { captureServerEvent } from '@/lib/posthog/server'
import { upsertContactFromSignal } from '@/lib/network/upsert-contact-from-signal'
import { saveUpcoming, UPCOMING_DAYS, type UpcomingCandidate } from './upcoming-events'
import type { CalendarConnection, RelationshipTag } from '@prisma/client'

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const THROTTLE_MS = 5 * 60 * 1000 // don't re-sync more than once per 5 minutes
const FIRST_SYNC_WINDOW_DAYS = 30 // first-ever sync is bounded, not full calendar history

interface GoogleCalendarAttendee {
  self?: boolean
  responseStatus?: string
  email?: string
  displayName?: string
}
interface GoogleCalendarEvent {
  id: string
  status?: string
  summary?: string
  description?: string
  location?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  attendees?: GoogleCalendarAttendee[]
  recurringEventId?: string // present on every instance of a recurring event (singleEvents=true still sets this)
}

// Testing-mode refresh tokens expire ~7 days after issue — a refresh
// failure here is expected, not a bug. Turns into a candidate-facing
// reconnect prompt (needsReconnectAt), never a silent failure. Mirrors
// sync-gmail.ts's ensureFreshAccessToken exactly.
async function ensureFreshAccessToken(connection: CalendarConnection): Promise<string | null> {
  const bufferMs = 2 * 60 * 1000
  if (connection.expiresAt.getTime() - bufferMs > Date.now()) {
    return connection.accessToken
  }
  try {
    const tokens = await refreshAccessToken(connection.refreshToken)
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000)
    await prisma.calendarConnection.update({
      where: { id: connection.id },
      data: { accessToken: tokens.access_token, expiresAt, needsReconnectAt: null },
    })
    return tokens.access_token
  } catch (error) {
    console.error('Calendar token refresh failed — flagging for reconnect:', error)
    await prisma.calendarConnection.update({
      where: { id: connection.id },
      data: { needsReconnectAt: new Date() },
    })
    return null
  }
}

/** Events in a window, or null when Google did not answer: the caller then keeps its place and tries the window again next time. */
async function listEvents(accessToken: string, timeMin: Date, timeMax: Date): Promise<GoogleCalendarEvent[] | null> {
  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  })
  const response = await fetch(`${CALENDAR_API}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    console.error(`Calendar events.list failed: ${response.status}`)
    return null
  }
  const data = (await response.json()) as { items?: GoogleCalendarEvent[] }
  return data.items ?? []
}

// A real "attended" signal requires another person invited and not declined
// by the candidate — a solo calendar block (focus time, a personal
// reminder) is never classified, no matter what the title says.
function candidateDeclined(event: GoogleCalendarEvent): boolean {
  const self = event.attendees?.find((a) => a.self)
  return self?.responseStatus === 'declined'
}

const ACTION_TYPE_BY_EVENT_TYPE: Partial<Record<string, string>> = {
  INTERVIEW: 'INTERVIEW_ATTENDED',
  NETWORKING_CALL: 'OUTREACH_CALL',
  LEARNING: 'LEARNING_SESSION_ATTENDED',
}

function eventActionLabel(eventType: string): string {
  if (eventType === 'INTERVIEW') return 'Attended an interview'
  if (eventType === 'LEARNING') return 'Attended a learning session'
  return 'Had a networking call'
}

// Only wired for NETWORKING_CALL/INTERVIEW at high confidence — a
// misclassified NEEDS_REVIEW event would otherwise pollute the candidate's
// network list with strangers from an ordinary team meeting.
const ATTENDEE_IMPORT_EVENT_TYPES = new Set(['NETWORKING_CALL', 'INTERVIEW'])

// Adds/enriches SupportNetworkContact rows for the other people on a
// networking call or interview. Never overwrites a candidate-confirmed
// `company` or existing relationshipTags — only fills gaps (inferred hints,
// and adding FORMER_COLLEAGUE when the domain-guessed company matches a
// past employer, which a candidate can always uncheck).
async function addAttendeesToNetwork(
  candidateId: string,
  attendees: GoogleCalendarAttendee[],
  autoTags: RelationshipTag[],
  workHistoryCompanies: string[]
): Promise<void> {
  const others = attendees.filter((a) => !a.self && a.email)

  for (const attendee of others) {
    const email = attendee.email!.toLowerCase()
    const name = attendee.displayName?.trim() || email.split('@')[0]
    const contact = await upsertContactFromSignal(candidateId, {
      email,
      name,
      source: 'CALENDAR_IMPORT',
      autoTags,
      workHistoryCompanies,
    })
    // Meeting with someone IS outreach — resets their "reach out, it's been
    // a while" staleness clock the same way an outbound email does (see
    // sync-gmail.ts's matching OutreachLog write), so a candidate who talks
    // to a contact regularly by call never gets nagged to "follow up" with
    // them despite having just met.
    if (contact) {
      await prisma.outreachLog
        .create({ data: { candidateId, contactId: contact.id, channel: 'MEETING' } })
        .catch((error) => console.error('Failed to auto-log meeting outreach:', error))
    }
  }
}

/** A timed event with someone else on it that the member did not decline. Anything else is never classified or kept. */
function isRealMeeting(event: GoogleCalendarEvent): event is GoogleCalendarEvent & { start: { dateTime: string } } {
  if (event.status === 'cancelled') return false
  if (!event.start?.dateTime) return false // all-day events carry no real "meeting happened" signal
  if (candidateDeclined(event)) return false
  return (event.attendees?.length ?? 0) >= 2 // needs at least one other invitee besides the candidate
}

function classify(event: GoogleCalendarEvent) {
  const title = event.summary ?? ''
  const description = event.description ?? ''
  const location = event.location ?? ''
  // The encoded-offset hour (not a Date().getHours() call, which would use
  // the server's own timezone) — Google returns dateTime with the
  // calendar's own local offset baked in, e.g. "2026-08-04T17:00:00-04:00",
  // so slicing the literal hour digits gives the organizer's local time
  // regardless of what timezone this server runs in.
  const startHour = event.start?.dateTime ? Number(event.start.dateTime.slice(11, 13)) : null
  // Weekday from the date portion pinned to noon UTC — reading getDay() off
  // a plain `new Date(dateTime)` would use the server's own timezone and
  // could shift the day near midnight; noon UTC stays inside the same
  // calendar day for any realistic offset.
  const isWeekday = event.start?.dateTime
    ? (() => {
        const day = new Date(`${event.start!.dateTime!.slice(0, 10)}T12:00:00Z`).getUTCDay()
        return day >= 1 && day <= 5
      })()
    : null
  const durationMinutes =
    event.start?.dateTime && event.end?.dateTime
      ? Math.round((new Date(event.end.dateTime).getTime() - new Date(event.start.dateTime).getTime()) / 60000)
      : null
  const classification = classifyCalendarEvent(title, description, location, {
    durationMinutes,
    startHour,
    isWeekday,
    isRecurring: Boolean(event.recurringEventId),
    // Guaranteed true here — isRealMeeting already requires it — but passed
    // explicitly rather than assumed inside the classifier itself.
    hasOtherAttendees: (event.attendees?.length ?? 0) >= 2,
  })
  return { classification, title, description, durationMinutes }
}

/** What the member said when the event was still ahead ("Is this a job interview?") outranks the keyword guess. */
function withAnswer(guess: ReturnType<typeof classifyCalendarEvent>, answer: string | null): ReturnType<typeof classifyCalendarEvent> {
  if (answer === 'interview') return { eventType: 'INTERVIEW', confidence: 'high' }
  if (answer === 'no' && guess.eventType === 'INTERVIEW') return { eventType: 'NOT_JOB_SEARCH', confidence: 'high' }
  return guess
}

async function processEvent(
  connection: CalendarConnection,
  event: GoogleCalendarEvent,
  workHistoryCompanies: string[],
  registeredAt: Date | null,
  answer: string | null
): Promise<boolean> {
  if (!isRealMeeting(event)) return false
  const { classification: guess, title, description, durationMinutes } = classify(event)
  const classification = withAnswer(guess, answer)
  const eventText = `${title} ${description}`
  const isRecruiterContact = matchRecruiterRoleMention(eventText)
  const isHiringManagerContact = matchHiringManagerRoleMention(eventText)
  const isCoachContact = matchCoachRoleMention(eventText)

  // First non-self attendee with an email — lets the needs-follow-up list
  // (see network/needs-follow-up.ts) know who a meeting was actually with,
  // without a separate attendee table.
  const counterpart = event.attendees?.find((a) => !a.self && a.email)

  await prisma.trackedCalendarEvent.create({
    data: {
      candidateId: connection.candidateId,
      connectionId: connection.id,
      externalEventId: event.id,
      eventType: classification.eventType,
      confidence: classification.confidence,
      reviewedAt: answer ? new Date() : null,
      title,
      durationMinutes,
      isRecruiterContact,
      startTime: new Date(event.start.dateTime),
      counterpartEmail: counterpart?.email?.toLowerCase() ?? null,
      counterpartName: counterpart?.displayName?.trim() || null,
    },
  })

  // Points only for high-confidence classified events — never for
  // NEEDS_REVIEW or NOT_JOB_SEARCH (don't guess, don't credit personal time)
  // — and never for an event that happened before this candidate
  // registered (a first sync's backfill window can reach back further than
  // that; see registeredAt in syncGoogleCalendarConnection). Attendee import
  // below stays ungated by registeredAt — a contact from a backfilled
  // historical meeting is still a real contact worth having in the network
  // list, same "keep real history, just don't score it" split as
  // sync-job-postings.ts's awardPoints.
  const eventDate = new Date(event.start.dateTime)
  const awardPoints = !registeredAt || eventDate >= registeredAt
  if (classification.confidence === 'high') {
    const actionType = ACTION_TYPE_BY_EVENT_TYPE[classification.eventType]
    if (actionType && awardPoints) {
      const effort = estimateActionEffort({ actionType })
      await autoCompleteEngagementAction(connection.candidateId, {
        actionType,
        text: eventActionLabel(classification.eventType),
        points: effort.points,
        estimatedMinutes: effort.minutes,
      }).catch((error) => console.error('Failed to auto-complete calendar-detected action:', error))
    }

    if (ATTENDEE_IMPORT_EVENT_TYPES.has(classification.eventType) && event.attendees) {
      const autoTags: RelationshipTag[] = []
      if (isRecruiterContact) autoTags.push('RECRUITER')
      if (isHiringManagerContact) autoTags.push('HIRING_MANAGER')
      if (isCoachContact) autoTags.push('COACH')
      await addAttendeesToNetwork(connection.candidateId, event.attendees, autoTags, workHistoryCompanies).catch(
        (error) => console.error('Failed to add calendar attendees to network list:', error)
      )
    }
  }

  captureServerEvent(connection.candidateId, 'calendar_event_detected', {
    eventType: classification.eventType,
    confidence: classification.confidence,
    isRecruiterContact,
  })

  return true
}

function toUpcoming(event: GoogleCalendarEvent & { start: { dateTime: string } }): UpcomingCandidate {
  const { classification, title } = classify(event)
  const counterpart = event.attendees?.find((a) => !a.self && a.email)
  return {
    externalEventId: event.id,
    title,
    startTime: new Date(event.start.dateTime),
    startLocal: event.start.dateTime.slice(0, 16),
    ...classification,
    counterpartName: counterpart?.displayName?.trim() || null,
    counterpartEmail: counterpart?.email?.toLowerCase() ?? null,
  }
}

export async function syncGoogleCalendarConnection(connectionId: string): Promise<{ synced: number } | null> {
  const connection = await prisma.calendarConnection.findUnique({ where: { id: connectionId } })
  if (!connection || connection.disconnectedAt) return null

  if (connection.lastSyncAt && Date.now() - connection.lastSyncAt.getTime() < THROTTLE_MS) {
    return { synced: 0 }
  }

  const accessToken = await ensureFreshAccessToken(connection)
  if (!accessToken) return null

  const timeMin = connection.lastSyncAt ?? new Date(Date.now() - FIRST_SYNC_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  // Only events that have already happened are a real "attended" signal —
  // never award points for a meeting still on the calendar.
  const timeMax = new Date()

  const [events, ahead] = await Promise.all([
    listEvents(accessToken, timeMin, timeMax),
    listEvents(accessToken, timeMax, new Date(timeMax.getTime() + UPCOMING_DAYS * 24 * 60 * 60 * 1000)),
  ])
  if (!events) return null

  // Same batched-existence-check pattern as sync-gmail.ts — one query
  // instead of one findUnique per event.
  const existing = await prisma.trackedCalendarEvent.findMany({
    where: { connectionId: connection.id, externalEventId: { in: events.map((e) => e.id) } },
    select: { externalEventId: true },
  })
  const existingIds = new Set(existing.map((e) => e.externalEventId))
  const answers = new Map(
    (
      await prisma.upcomingCalendarEvent.findMany({
        where: { connectionId: connection.id, answer: { not: null }, startTime: { lte: timeMax } },
        select: { externalEventId: true, answer: true },
        take: 50,
      })
    ).map((a) => [a.externalEventId, a.answer]),
  )
  const newEvents = events.filter((e) => !existingIds.has(e.id))

  // Fetched once per sync, not once per event — feeds the FORMER_COLLEAGUE
  // auto-tag when a networking-call/interview attendee's email domain
  // matches a past employer.
  const [workHistory, candidate] = await Promise.all([
    prisma.workHistoryEntry.findMany({
      where: { candidateId: connection.candidateId },
      select: { companyName: true },
    }),
    prisma.candidateProfile.findUnique({
      where: { id: connection.candidateId },
      select: { registrationCompletedAt: true },
    }),
  ])
  const workHistoryCompanies = workHistory.map((w) => w.companyName)
  // Same reasoning as sync-gmail.ts's registeredAt — a first-ever sync can
  // backfill weeks of real calendar history, but that predates this
  // candidate having an account, so it shouldn't inflate whatever week it
  // lands in.
  const registeredAt = candidate?.registrationCompletedAt ?? null

  let synced = 0
  for (const event of newEvents) {
    if (await processEvent(connection, event, workHistoryCompanies, registeredAt, answers.get(event.id) ?? null)) synced++
  }

  // What is still ahead, for "interview tomorrow" on Home and in the daily email. After the past events, so an answer is read before
  // its row goes. It never holds up or fails the sync above.
  if (ahead) await saveUpcoming(connection, ahead.filter(isRealMeeting).map(toUpcoming)).catch((error) => console.error('Failed to save upcoming events:', error))

  await prisma.calendarConnection.update({ where: { id: connection.id }, data: { lastSyncAt: new Date() } })
  return { synced }
}
