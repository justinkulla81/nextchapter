import { CrmTodayList } from '@/components/admin/CrmTodayList'
import type { CheckLink, TodayItem } from '@/lib/crm/today'

// CRM Home's Today list (support/admin/crm/home), the component that ships, fed sample rows shaped like production's on 2026-12-03
// (105 unanswered replies, 197 to-dos due, 108 people and 22 deals past their follow-up date, ~80 of them over 30 days old).
// Fictional people and organizations.
const NOW = new Date('2026-12-03T15:00:00Z')
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000)
const p = (id: string) => `/support/admin/crm/people/${id}`
const em = (n: number, k: number, last = 9) => ({ newsletters: n, lastNewsletter: n ? ago(last) : null, personal: k, lastPersonal: k ? ago(last + 3) : null })

const ITEMS: TodayItem[] = [
  { key: 'reply:a1', kind: 'reply', id: 'a1', group: 'reply', who: { name: 'Dana Whitfield', href: p('1'), org: 'Riverbend Workforce Board' }, why: 'Replied: “Re: pilot for laid-off analysts, can we talk Tuesday?”', at: ago(1), lastTouch: ago(1), emails: em(3, 4), rank: { score: 78, why: 'replied 1 days ago · warm path in · quality A' } },
  { key: 'reply:a2', kind: 'reply', id: 'a2', group: 'reply', who: { name: 'Marcus Ilunga', href: p('2'), org: 'Lakeshore Community College' }, why: 'Replied: “Re: November employment report”', at: ago(3), lastTouch: ago(3), emails: em(2, 1), rank: { score: 61, why: 'replied 3 days ago · quality B' } },
  { key: 'reply:a3', kind: 'reply', id: 'a3', group: 'reply', who: { name: 'Priya Natarajan', href: p('3'), org: 'Harbor Foundation' }, why: 'Replied: “Thanks, send me the one-pager”', at: ago(6), lastTouch: ago(6), emails: em(0, 2), rank: { score: 55, why: 'replied 6 days ago · an open grant they can apply for' } },
  { key: 'task:t1', kind: 'task', id: 't1', group: 'due', who: { name: 'Elena Varga', href: p('4'), org: 'Northfield Economic Development' }, why: 'To-do: Send the pilot pricing she asked for at Monday’s meeting', at: ago(0), lastTouch: ago(2), emails: em(1, 3), rank: { score: 72, why: 'due today · warm path in' }, next: 'Email pricing sheet' },
  { key: 'task:t2', kind: 'task', id: 't2', group: 'due', who: { name: 'Tom Okafor', href: p('5'), org: 'Cedar County Job Center' }, why: 'To-do: Book a call about the RFP questions', at: ago(4), lastTouch: ago(11), emails: em(3, 1), rank: { score: 64, why: 'overdue by 4 days · quality B' } },
  { key: 'task:t3', kind: 'task', id: 't3', group: 'due', who: { name: 'Grace Lindqvist', href: p('6'), org: null }, why: 'To-do: Thank-you note after the panel', at: ago(9), lastTouch: ago(16), emails: em(2, 0), rank: { score: 40, why: 'overdue by 9 days · no contact for 16+ days' } },
  { key: 'opportunity:o1', kind: 'opportunity', id: 'o1', group: 'follow', who: { name: 'Pine Valley Workforce Alliance', href: '/support/admin/crm/organizations/o1', org: 'Rapid response pilot' }, why: 'You promised: “I’ll send a proposal by Friday”', at: ago(2), lastTouch: ago(9), rank: { score: 69, why: 'overdue by 2 days · well along the pipeline' }, next: 'Proposal draft' },
  { key: 'person:f1', kind: 'person', id: 'f1', group: 'follow', who: { name: 'Jordan Blake', href: p('7'), org: 'Summit Bank' }, why: 'Follow up: check in after their reorg news', at: ago(5), lastTouch: ago(34), emails: em(4, 2), rank: { score: 47, why: 'overdue by 5 days · no contact for 34+ days' } },
  { key: 'person:f2', kind: 'person', id: 'f2', group: 'follow', who: { name: 'Rosa Delgado', href: p('8'), org: 'Metro Alumni Career Network' }, why: 'Follow up (no note)', at: ago(12), lastTouch: ago(40), emails: em(2, 0), rank: { score: 31, why: 'overdue by 12 days · no contact for 40+ days' } },
  { key: 'task:t9', kind: 'task', id: 't9', group: 'old', who: { name: 'Ken Ashford', href: p('9'), org: 'Westgate Partners' }, why: 'To-do: Intro to their HR lead', at: ago(43), lastTouch: ago(51), emails: em(1, 1), rank: { score: 22, why: 'overdue by 43 days · no contact for 51+ days' } },
  { key: 'person:f9', kind: 'person', id: 'f9', group: 'old', who: { name: 'Leah Moreno', href: p('10'), org: 'Brightline Health' }, why: 'Follow up: after the conference', at: ago(38), lastTouch: ago(60), emails: em(3, 0), rank: { score: 18, why: 'no contact for 60+ days' } },
  { key: 'opportunity:o9', kind: 'opportunity', id: 'o9', group: 'old', who: { name: 'Granite State Careers', href: '/support/admin/crm/organizations/o9', org: 'Outplacement partnership' }, why: 'Next step was due: send case study', at: ago(41), lastTouch: ago(58), rank: { score: 15, why: 'no contact for 58+ days' } },
]

const CHECKS: CheckLink[] = [
  { label: 'emails to confirm as outreach', count: 366, href: '/support/admin/crm/needs-review' },
  { label: 'sign-ups that may be people you invited', count: 2, href: '/support/admin/crm/needs-completion' },
  { label: 'contact form messages', count: 3, href: '/support/admin/crm/contact-messages' },
]

export function CrmToday() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">CRM</h1>
        <p className="mt-1 text-sm text-muted-foreground">What needs you today, then what went out and came back.</p>
      </header>
      <CrmTodayList items={ITEMS} checks={CHECKS} now={NOW} preview />
    </div>
  )
}
