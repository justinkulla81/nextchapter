// "Your list" on Home: what to do today, this week, and what they are waiting on. Built from what is already tracked (interviews,
// replies and thank-yous owed, applications, courses, fractional platforms). Pure: coach.test.ts.
import type { NeedsFollowUpItem } from '@/lib/network/needs-follow-up'
import type { PlatformFact } from './noticed'
import { orgNamesMatch } from '@/lib/text/org-name-match'
import { isInterview, shouldAsk, whenWords } from './upcoming'

export interface ListItem { key: string; title: string; fact: string; href: string | null; external?: boolean; /** Set: ask "Is this a job interview?" instead of a tick box. */ askEventId?: string }
export interface CoachList { today: ListItem[]; week: ListItem[]; waiting: ListItem[] }

const DAY = 86_400_000
const MAX = 5
const days = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)
const since = (d: Date, now: Date) => Math.floor((now.getTime() - d.getTime()) / DAY)

export function composeList(i: {
  now: Date
  upcoming: { id: string; title: string | null; startTime: Date; startLocal: string; eventType: string; confidence: string; companyName: string | null; counterpartName: string | null; answer: string | null }[]
  followUps: NeedsFollowUpItem[]
  waiting: { id: string; title: string | null; companyName: string | null; appliedAt: Date }[]
  platforms: (PlatformFact & { key: string })[]
  done: ReadonlySet<string>
}): CoachList {
  const { now } = i
  const today: ListItem[] = []
  const week: ListItem[] = []
  const waiting: ListItem[] = []

  for (const e of i.upcoming) {
    const soon = e.startTime.getTime() - now.getTime() < 2 * DAY
    const when = whenWords(e.startLocal, e.startTime, now)
    if (shouldAsk(e)) {
      today.push({ key: `ask:${e.id}`, title: 'Is this a job interview?', fact: `“${e.title || 'Untitled event'}”, ${when}`, href: null, askEventId: e.id })
    } else if (isInterview(e)) {
      const item = { key: `prep:${e.id}`, title: `Prepare for ${e.companyName ?? e.counterpartName ?? 'your interview'}`, fact: `Interview ${when}.`, href: '/dashboard/interview-prep' }
      ;(soon ? today : week).push(item)
    }
  }
  for (const f of i.followUps) {
    const n = since(f.date, now)
    const base = { href: f.gmailHref, external: true }
    if (f.kind === 'meeting') today.push({ ...base, key: `fu:${f.sourceId}`, title: `Thank ${f.contactName}`, fact: `You met ${days(n)} and haven’t written yet.` })
    else if (f.kind === 'inbound-email') today.push({ ...base, key: `fu:${f.sourceId}`, title: `Reply to ${f.contactName}`, fact: `They wrote ${days(n)}.` })
    else if (f.kind === 'unanswered-outbound') week.push({ ...base, key: `fu:${f.sourceId}`, title: `Follow up with ${f.contactName}`, fact: `You wrote ${days(n)} and haven’t heard back.` })
    // An interview from the calendar is already above; one they marked with no time yet is worth preparing for.
    else if (!f.sourceId.startsWith('event:') && !f.scheduledTime) week.push({ key: `prep:${f.sourceId}`, title: `Prepare for ${f.contactName}`, fact: 'You told us you have an interview. No date on your calendar yet.', href: '/dashboard/interview-prep' })
  }
  const interviewing = i.upcoming.filter(isInterview).map((e) => e.companyName).filter((c): c is string => !!c)
  for (const a of i.waiting) {
    if (interviewing.some((c) => orgNamesMatch(c, a.companyName!))) continue
    const n = since(a.appliedAt, now)
    const fact = `You applied ${days(n)}${a.title ? ` for ${a.title}` : ''}.`
    if (n >= 7) week.push({ key: `app:${a.id}`, title: `Follow up with ${a.companyName}`, fact, href: '/dashboard/find-my-job' })
    else waiting.push({ key: `app:${a.id}`, title: a.companyName!, fact: `${fact} Nothing to do yet.`, href: null })
  }
  const course = i.platforms.find((p) => p.kind === 'LEARNING' && ['ENROLLED', 'LEARNING', 'EXAM_BOOKED'].includes(p.stage))
  if (course) week.push({ key: `course:${course.key}`, title: `Work on ${course.courseTitle ?? `your ${course.name} course`}`, fact: 'Finish it, then add it to your résumé.', href: '/dashboard/learning' })
  const work = i.platforms.find((p) => p.kind === 'WORK' && p.stage === 'SIGNED_UP')
  if (work) week.push({ key: `work:${work.key}`, title: 'Take one fractional work step', fact: `You signed up on ${work.name}. Apply to one project.`, href: '/dashboard/find-my-job?part=independent' })

  const open = (items: ListItem[]) => items.filter((x) => !i.done.has(x.key)).slice(0, MAX)
  return { today: open(today), week: open(week), waiting: open(waiting) }
}
