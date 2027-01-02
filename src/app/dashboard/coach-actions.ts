'use server'

import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { captureServerEvent } from '@/lib/posthog/server'
import { logOutreachSent } from '@/lib/activity-log/log'
import { getMondayOfWeek } from '@/lib/weekly/sprint'
import { COACH_KINDS, type CoachKind } from '@/lib/weekly-coach/coach'
import { firstReadRunning } from '@/lib/onboarding/scan-counts'

// The weekly coach's writes: this week's fix done, a list item ticked, and the answer to "Is this a job interview?". Each touches only
// the signed-in member's own rows, and nothing in their Google account.

async function me(): Promise<string | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  return (await prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } }))?.id ?? null
}

/** They did this week's fix. A note they sent is logged as outreach, once, the same way every other "I sent it" is. */
export async function markCoachDone(input: { kind: string; via: 'sent' | 'pick' | 'link'; note?: string; contactId?: string | null }): Promise<{ ok: boolean }> {
  const candidateId = await me()
  if (!candidateId || !COACH_KINDS.includes(input.kind as CoachKind)) return { ok: false }
  const kind = input.kind as CoachKind
  const now = new Date()
  const weekStart = getMondayOfWeek(now)
  await prisma.coachWeek.upsert({
    where: { candidateId_weekStart: { candidateId, weekStart } },
    create: { candidateId, weekStart, kind, actedAt: now },
    update: { actedAt: now },
  })
  if (input.via === 'sent' && input.note) {
    await logOutreachSent(candidateId, { source: 'outreach_coach', note: input.note.slice(0, 2000), contactId: input.contactId ?? null, templateType: 'weekly_coach' }, now)
  }
  captureServerEvent(candidateId, 'weekly_coach_done', { kind, via: input.via, hasContact: !!input.contactId, weekStart: weekStart.toISOString().slice(0, 10) })
  return { ok: true }
}

const ITEM_KEY = /^(prep|fu|app|course|work):[\w:.-]{1,80}$/

export async function tickCoachItem(key: string, done: boolean): Promise<{ ok: boolean }> {
  const candidateId = await me()
  if (!candidateId || !ITEM_KEY.test(key)) return { ok: false }
  const weekStart = getMondayOfWeek(new Date())
  const row = await prisma.coachWeek.findUnique({ where: { candidateId_weekStart: { candidateId, weekStart } }, select: { doneKeys: true } })
  const doneKeys = [...(row?.doneKeys ?? []).filter((k) => k !== key), ...(done ? [key] : [])].slice(-100)
  await prisma.coachWeek.upsert({ where: { candidateId_weekStart: { candidateId, weekStart } }, create: { candidateId, weekStart, kind: 'new', doneKeys }, update: { doneKeys } })
  captureServerEvent(candidateId, 'coach_list_item_ticked', { itemKind: key.split(':')[0], itemKey: key, done })
  return { ok: true }
}

/** "Is this a job interview?" Only their own event can be answered; null undoes it. */
export async function answerUpcomingEvent(eventId: string, answer: 'interview' | 'no' | null): Promise<{ ok: boolean }> {
  const candidateId = await me()
  if (!candidateId || (answer !== null && answer !== 'interview' && answer !== 'no')) return { ok: false }
  const { count } = await prisma.upcomingCalendarEvent.updateMany({ where: { id: String(eventId), candidateId }, data: { answer, answeredAt: answer ? new Date() : null } })
  if (!count) return { ok: false }
  captureServerEvent(candidateId, 'upcoming_event_answered', { eventId, answer })
  return { ok: true }
}

/** Whether the first read of Gmail and Calendar is still running, for the first-look page while it waits. */
export async function pollFirstLook(): Promise<{ reading: boolean }> {
  const candidateId = await me()
  return { reading: !!candidateId && (await firstReadRunning(candidateId)) }
}
