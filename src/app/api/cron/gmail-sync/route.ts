import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { syncGmailConnection } from '@/lib/email-tracking/sync-gmail'
import { syncGoogleCalendarConnection } from '@/lib/calendar-tracking/sync-google-calendar'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 300

/**
 * Hourly background Gmail sync for every connected candidate.
 *
 * The sync used to run only when a candidate opened a dashboard page, so
 * mail from a week away sat unread until they came back — and then had to
 * be caught up inside a single page request. This walks each connection
 * forward from its own bookmark (see syncGmailConnection); a mailbox that's
 * behind catches up across successive runs rather than in one.
 */
export const GET = withCronRun('gmail-sync', async () => {

  const started = Date.now()
  // Leave headroom under maxDuration for the day in flight to finish.
  const deadline = started + 220_000
  const connections = await prisma.emailConnection.findMany({
    where: { disconnectedAt: null, needsReconnectAt: null },
    // The furthest-behind mailbox first, so a backlog is never starved.
    orderBy: { lastSyncAt: { sort: 'asc', nulls: 'first' } },
    select: { id: true },
  })

  const results: { id: string; synced: number; caughtUp?: boolean }[] = []
  for (const c of connections) {
    if (Date.now() > deadline) break
    try {
      const r = await syncGmailConnection(c.id, { maxMessages: 2000, ignoreThrottle: true, deadline })
      if (r) results.push({ id: c.id, ...r })
    } catch (error) {
      console.error('Background Gmail sync failed for connection', c.id, error)
    }
  }
  // Calendars, so tomorrow's interview is known without the member opening a page. One read of Google a calendar, at most every 3 hours.
  const calendars = await prisma.calendarConnection.findMany({
    where: { disconnectedAt: null, needsReconnectAt: null, OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(started - 3 * 60 * 60 * 1000) } }] },
    orderBy: { lastSyncAt: { sort: 'asc', nulls: 'first' } },
    select: { id: true },
    take: 500,
  })
  let calendarsSynced = 0
  for (const c of calendars) {
    if (Date.now() > started + 260_000) break
    try {
      if (await syncGoogleCalendarConnection(c.id)) calendarsSynced++
    } catch (error) {
      console.error('Background Calendar sync failed for connection', c.id, error)
    }
  }
  return NextResponse.json({ connections: connections.length, ran: results.length, calendars: calendars.length, calendarsSynced, results, ms: Date.now() - started })
})
