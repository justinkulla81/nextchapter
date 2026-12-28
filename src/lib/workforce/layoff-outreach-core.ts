// Rapid response outreach on a layoff notice in the organization's region, pure parts (no database). The organization sees the
// company's people NextChapter holds (only addresses Hunter called deliverable are offered to email), adds its own contacts (kept on
// its side), and drafts an "Offer rapid response" email it sends itself from its own mail. The offer is logged on the notice for its
// team, with a follow-up date that shows as a to-do.

import { addressVerdict } from '@/lib/mailing/address-check'
import { isHrLeaderTitle } from '@/lib/crm/org-domains'
import type { Draft } from './relocators-core'

/** The rest of an HR department, by title (the same words as the layoff alert's grouping). */
const HR_TEAM = /human resources|\bhr\b|people (operations|partner|team|&|and culture)|total rewards|compensation|benefits|employee relations|labor relations|talent|recruit|workforce|learning/i

export type CompanyContact = {
  key: string
  name: string
  title: string | null
  email: string | null
  phone: string | null
  linkedin: string | null
  /** 'nc': a person NextChapter holds; 'org': one the organization added. */
  from: 'nc' | 'org'
  hr: 0 | 1 | 2
}

/** 0 head of HR, 1 the rest of HR, 2 anyone else. */
export function hrRank(title: string | null): 0 | 1 | 2 {
  if (isHrLeaderTitle(title)) return 0
  return title && HR_TEAM.test(title) ? 1 : 2
}

/** An address the organization may be offered to email: only one Hunter called deliverable. A never-checked address is not offered. */
export function sendableEmail(email: string | null, status: string | null): string | null {
  if (!email) return null
  return addressVerdict(status, true) === 'send' ? email : null
}

function linkedinHref(u: string | null): string | null {
  const t = u?.trim()
  if (!t) return null
  const full = /^https?:\/\//i.test(t) ? t : `https://${t}`
  return /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(full) ? full : null
}

export type CrmContactRow = { personId: string; fullName: string; title: string | null; email: string | null; emailVerifiedStatus: string | null; phone: string | null; linkedinUrl: string | null }

/** NextChapter's people at the company, HR first, people with a sendable address before the rest. At most `limit`. */
export function companyContacts(rows: CrmContactRow[], limit = 6): CompanyContact[] {
  const seen = new Set<string>()
  return rows
    .filter((r) => (seen.has(r.personId) ? false : (seen.add(r.personId), true)))
    .map((r): CompanyContact => ({ key: `nc:${r.personId}`, name: r.fullName, title: r.title?.trim() || null, email: sendableEmail(r.email, r.emailVerifiedStatus), phone: r.phone, linkedin: linkedinHref(r.linkedinUrl), from: 'nc', hr: hrRank(r.title) }))
    .sort((a, b) => a.hr - b.hr || Number(!a.email) - Number(!b.email) || a.name.localeCompare(b.name))
    .slice(0, limit)
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type OrgContactInput = { name: string; title: string | null; email: string | null; phone: string | null; note: string | null; shareWithNc: boolean }

export function validateOrgContact(f: { get: (k: string) => string | null }): { error: string } | { value: OrgContactInput } {
  const s = (k: string, max: number) => (f.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const name = s('name', 120)
  if (!name) return { error: 'Add the contact’s name.' }
  const email = s('email', 200).toLowerCase() || null
  if (email && !EMAIL.test(email)) return { error: 'That email does not look right. Fix it or leave it blank.' }
  const phone = s('phone', 40) || null
  if (!email && !phone) return { error: 'Add an email or a phone number, so your team can reach them.' }
  return { value: { name, title: s('title', 120) || null, email, phone, note: s('note', 500) || null, shareWithNc: f.get('shareWithNc') === 'on' } }
}

/** Three working days out, at noon UTC: when to check whether the company answered. */
export function followUpDate(from: Date): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 12))
  let left = 3
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1)
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) left--
  }
  return d
}

const first = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || null

/**
 * "Reach out to the employer" (owner, 2026-12-23): one email that offers the three things together: free NextChapter accounts for the
 * affected staff (the layoff's seat sign-up page), introductions to member employers that are hiring (how many), and the region's
 * workforce board's training money (named when known). The organization sends it from its own mail; NextChapter sends nothing.
 */
export function rapidResponseDraft(args: { org: string; employer: string; contactName: string | null; contactEmail: string | null; workers: number | null; signUpUrl: string | null; sender: string | null; hiringMembers?: number | null; boardName?: string | null }): Draft {
  const hi = first(args.contactName)
  const people = args.workers ? `the ${args.workers.toLocaleString('en-US')} people affected` : 'the people affected'
  const hiring = args.hiringMembers && args.hiringMembers > 0
    ? `introductions to ${args.hiringMembers === 1 ? 'a member employer' : `${args.hiringMembers.toLocaleString('en-US')} member employers`} of ours that ${args.hiringMembers === 1 ? 'is' : 'are'} hiring now, for the people whose skills fit`
    : 'introductions to local employers who are hiring for their skills'
  const board = args.boardName ? `training money through ${args.boardName}, the region’s workforce board, for anyone who wants to retrain` : 'training money through the region’s workforce board, for anyone who wants to retrain'
  const body = [
    `Hi ${hi ?? `${args.employer} team`},`,
    '',
    `We saw the layoff notice for ${args.employer}. ${args.org} can help ${people} land their next job here, at no cost to you or them:`,
    '',
    `- free NextChapter accounts for each person: their job market, a plan, and coaching${args.signUpUrl ? '' : ' (we will send you a sign-up link to share)'}`,
    `- ${hiring}`,
    `- ${board}`,
    ...(args.signUpUrl ? ['', `Your team can sign up here: ${args.signUpUrl}`] : []),
    '',
    'If that would help, reply and we will set it up. Could we talk this week?',
    '',
    args.sender ? `${args.sender}\n${args.org}` : args.org,
  ].join('\n')
  return { to: args.contactEmail, subject: `Support for your team after the ${args.employer} layoff`, body }
}

// ── To-dos for the wizard and Home ─────────────────────────────────────────────────────────────────────────────────────────

export type LayoffTodo = { warnNoticeId: string; title: string; why: string; href: string; due: Date | null; kind: 'reach_out' | 'follow_up' }

type NoticeRow = { id: string; employer: string; county: string | null; state: string | null; employees: number | null; noticeDate: Date | null }
type OutreachRow = { warnNoticeId: string; kind: string; followUpOn: Date | null; doneAt: Date | null; contactName: string | null }

/**
 * A region's layoffs as to-dos: a notice nobody on the team has offered rapid response for yet ("Offer rapid response to X"),
 * and an offer whose follow-up date has come ("Follow up with X"). Newest notices first; follow-ups first of all.
 */
export function layoffTodos(notices: NoticeRow[], outreach: OutreachRow[], href: (id: string) => string, now = new Date()): LayoffTodo[] {
  const offers = new Map<string, OutreachRow[]>()
  for (const o of outreach) if (o.kind === 'OFFER') offers.set(o.warnNoticeId, [...(offers.get(o.warnNoticeId) ?? []), o])
  const where = (n: NoticeRow) => [n.county, n.state].filter(Boolean).join(', ')
  const follow: LayoffTodo[] = []
  const reach: LayoffTodo[] = []
  for (const n of notices) {
    const mine = offers.get(n.id) ?? []
    if (!mine.length) {
      reach.push({ warnNoticeId: n.id, kind: 'reach_out', title: `Offer rapid response to ${n.employer}`, why: `${n.employees ? `${n.employees.toLocaleString('en-US')} workers` : 'A layoff'}${where(n) ? ` in ${where(n)}` : ''}. No one on your team has reached out yet.`, href: href(n.id), due: null })
      continue
    }
    const due = mine.filter((o) => !o.doneAt && o.followUpOn && o.followUpOn.getTime() <= now.getTime())
    if (due.length) follow.push({ warnNoticeId: n.id, kind: 'follow_up', title: `Follow up with ${n.employer}`, why: `You offered rapid response${due[0].contactName ? ` to ${due[0].contactName}` : ''}. Did they answer?`, href: href(n.id), due: due[0].followUpOn })
  }
  return [...follow, ...reach]
}
