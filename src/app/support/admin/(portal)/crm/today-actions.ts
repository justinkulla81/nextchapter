'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import type { TodayAction, TodayKind } from '@/lib/crm/today'

const WEEK = 7 * 86_400_000
const MAX = 500

/**
 * Done, Snooze a week or Not needed on rows of the CRM Today list, one or many. Each changes the record itself, so every other page
 * agrees: a to-do is closed (DONE or CANCELLED) or its due date moves a week; a person's or deal's follow-up date is cleared or moves
 * a week. A reply has no date of its own, so it is closed (or hidden for a week) in CrmTodayDismissal, keyed by that email; a newer
 * reply from the same person shows up again.
 */
export async function actOnToday(rows: { kind: TodayKind; id: string }[], action: TodayAction): Promise<{ changed: number }> {
  const admin = await requireAdmin()
  const now = new Date()
  const inAWeek = new Date(now.getTime() + WEEK)
  const ids = (k: TodayKind) => [...new Set(rows.filter((r) => r.kind === k).map((r) => String(r.id)))].slice(0, MAX)
  const tasks = ids('task'), people = ids('person'), opps = ids('opportunity'), replies = ids('reply')
  let changed = 0

  if (tasks.length) {
    changed += (await prisma.crmTask.updateMany({
      where: { id: { in: tasks }, status: 'OPEN' },
      data: action === 'snooze' ? { dueAt: inAWeek } : { status: action === 'done' ? 'DONE' : 'CANCELLED', completedAt: now },
    })).count
  }
  if (people.length) {
    changed += (await prisma.crmPerson.updateMany({
      where: { id: { in: people } },
      data: { nextFollowUpAt: action === 'snooze' ? inAWeek : null },
    })).count
  }
  if (opps.length) {
    if (action === 'snooze') {
      // Only the dates that are set move; an empty one stays empty.
      changed += (await prisma.crmOpportunity.updateMany({ where: { id: { in: opps }, committedFollowUpAt: { not: null } }, data: { committedFollowUpAt: inAWeek } })).count
      await prisma.crmOpportunity.updateMany({ where: { id: { in: opps }, nextStepDueAt: { not: null } }, data: { nextStepDueAt: inAWeek } })
    } else {
      changed += (await prisma.crmOpportunity.updateMany({ where: { id: { in: opps } }, data: { committedFollowUpAt: null, nextStepDueAt: null } })).count
    }
  }
  for (const id of replies) {
    const key = `reply:${id}`
    const data = { until: action === 'snooze' ? inAWeek : null, action, byEmail: admin.email ?? null }
    await prisma.crmTodayDismissal.upsert({ where: { key }, create: { key, ...data }, update: data })
    changed++
  }

  captureServerEvent(admin.email ?? 'admin', 'crm_today_saved', { action, count: rows.length, changed, tasks: tasks.length, people: people.length, opportunities: opps.length, replies: replies.length })
  revalidatePath('/support/admin/crm/home')
  return { changed }
}
