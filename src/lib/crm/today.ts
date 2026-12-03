import type { EmailCounts } from '@/lib/crm/email-counts'

// The CRM Today list (owner, 2026-12-03: "simplify the CRM so to dos are more obvious ... and i can clear actions faster"). One list
// on CRM Home in place of the separate to-do, people-queue and company-queue pages: every row says who, why it is there, the last
// touch, how often we have emailed them and the next step, and every row closes the same way (Done, Snooze a week, Not needed).
// Shared by the server loader (today-load.ts), the client list (CrmTodayList) and the dev-preview mockup.

export type TodayKind = 'reply' | 'task' | 'person' | 'opportunity'
export type TodayGroup = 'reply' | 'due' | 'follow' | 'old'
export type TodayAction = 'done' | 'snooze' | 'not_needed'

export const TODAY_GROUPS: { key: TodayGroup; title: string; hint: string }[] = [
  { key: 'reply', title: 'Reply needed', hint: 'they wrote last' },
  { key: 'due', title: 'Due', hint: 'to-dos due today or overdue' },
  { key: 'follow', title: 'Follow up', hint: 'follow-up dates you set that have passed' },
  { key: 'old', title: 'Overdue more than 30 days', hint: 'probably stale: close what no longer applies' },
]

/** Older than this, an overdue to-do or follow-up moves to the "Overdue more than 30 days" group. */
export const OLD_DAYS = 30

export interface TodayItem {
  /** Unique across kinds: "task:<id>", "person:<id>", "opportunity:<id>", "reply:<inbound activity id>". */
  key: string
  kind: TodayKind
  /** The record the buttons change: the task, person or opportunity id; for a reply, the inbound email's activity id. */
  id: string
  group: TodayGroup
  who: { name: string; href: string; org?: string | null }
  /** Why it is on the list, one line: "To-do: send the deck", "Replied: Re: pilot dates". */
  why: string
  /** When it was due or arrived; drives "3 days overdue" / "2 days ago". */
  at: Date
  lastTouch: Date | null
  /** Email counts of the person behind the row, when there is one. */
  emails?: EmailCounts
  /** The person's or opportunity's priority score and its reasons, so the order can be checked. */
  rank?: { score: number; why: string | null } | null
  next?: string | null
}

export interface CheckLink { label: string; count: number; href: string }

/** "3 days overdue", "due today", "2 days ago". */
export function whenLabel(item: Pick<TodayItem, 'at' | 'kind'>, now: Date): string {
  const days = Math.floor((now.getTime() - item.at.getTime()) / 86_400_000)
  if (item.kind === 'reply') return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  if (days < 0) return 'due today'
  if (days === 0) return 'due today'
  return `${days} day${days === 1 ? '' : 's'} overdue`
}

export function lastTouchLabel(d: Date | null, now: Date): string {
  if (!d) return 'never contacted'
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000)
  if (days <= 0) return 'last touch today'
  if (days === 1) return 'last touch yesterday'
  if (days < 60) return `last touch ${days} days ago`
  return `last touch ${Math.floor(days / 30)} months ago`
}
