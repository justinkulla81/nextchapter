// Raiser's Edge NXT records -> NextChapter roster and gift rows, and NextChapter updates -> what is written back.
// Pure, so every rule here is unit-tested (src/test/blackbaud-map.test.ts).

import { createHash } from 'node:crypto'
import type { InstitutionAffiliation } from '@prisma/client'
import { giftDedupeKey, type GiftRow } from '../crm-csv'

export type SkyConstituent = {
  id: string
  lookup_id?: string | null
  type?: string | null
  first?: string | null
  last?: string | null
  email?: { address?: string | null; do_not_email?: boolean | null; inactive?: boolean | null } | null
  deceased?: boolean | null
  inactive?: boolean | null
  date_modified?: string | null
}

export type SkyConstituentCode = { constituent_id: string; description?: string | null; inactive?: boolean | null }

/** An education record: Raiser's Edge keeps class year, degree and majors here, not on the constituent. */
export type SkyEducation = { constituent_id: string; class_of?: string | null; degree?: string | null; majors?: string[] | null; primary?: boolean | null; status?: string | null }

/** The education that stands for the constituent: the primary one, else the latest class year. */
export function mainEducation(eds: SkyEducation[]): SkyEducation | null {
  if (!eds.length) return null
  const year = (e: SkyEducation) => (e.class_of && /^\d{4}$/.test(e.class_of.trim()) ? Number(e.class_of.trim()) : 0)
  return eds.find((e) => e.primary) ?? [...eds].sort((a, b) => year(b) - year(a))[0]
}

export type SkyGift = {
  id: string
  constituent_id?: string | null
  amount?: { value?: number | null } | null
  date?: string | null
  type?: string | null
  date_modified?: string | null
  gift_splits?: { fund_id?: string | null; appeal_id?: string | null; amount?: { value?: number | null } | null }[] | null
}

/** Which roster affiliation a Raiser's Edge constituent code means, by its wording. Null: not a roster code. */
export function affiliationFromCode(description: string): InstitutionAffiliation | null {
  const d = description.toLowerCase()
  if (/\b(faculty|staff|employee)\b/.test(d) && /\balum/.test(d)) return 'STAFF_ALUM'
  if (/\balum(n[ai]|nus|nae|ni)?\b|\bgraduate\b/.test(d)) return 'ALUM'
  if (/\bstudent\b/.test(d)) return 'STUDENT'
  if (/\bparent\b/.test(d)) return 'PARENT'
  return null
}

const RANK: InstitutionAffiliation[] = ['ALUM', 'STAFF_ALUM', 'STUDENT', 'PARENT']

/** The strongest roster affiliation among a constituent's active codes: an alum who is also a parent is an alum. */
export function affiliationFor(codes: SkyConstituentCode[]): InstitutionAffiliation | null {
  const found = new Set(codes.filter((c) => !c.inactive && c.description).map((c) => affiliationFromCode(c.description!)).filter((a): a is InstitutionAffiliation => !!a))
  return RANK.find((a) => found.has(a)) ?? null
}

export type SkipReason = 'not_a_person' | 'deceased' | 'inactive' | 'no_email' | 'not_on_roster'

/**
 * A roster record (the CSV column names, for parseRosterRecords) for one constituent, or why it is left out.
 * On the roster: living, active individuals with an email who hold an alumni, student or parent code, or have a class
 * year on an education record. Friends, organizations and donors with no tie to the college are not alumni. The external id is the lookup id
 * (the "Constituent ID" a CSV export carries), so people loaded from a file earlier are matched, not duplicated.
 * Employer and title are left out: the record is not where Raiser's Edge keeps them, and leaving them out keeps what
 * the roster already holds.
 */
export function rosterRecord(c: SkyConstituent, codes: SkyConstituentCode[], educations: SkyEducation[] = []): { record: Record<string, unknown> } | { skip: SkipReason } {
  if (c.type && c.type.toLowerCase() !== 'individual') return { skip: 'not_a_person' }
  if (c.deceased) return { skip: 'deceased' }
  if (c.inactive) return { skip: 'inactive' }
  const email = c.email?.address?.trim()
  if (!email || c.email?.inactive) return { skip: 'no_email' }
  const ed = mainEducation(educations)
  const classYear = ed?.class_of && /^\d{4}$/.test(ed.class_of.trim()) ? ed.class_of.trim() : ''
  const affiliation = affiliationFor(codes) ?? (classYear ? 'ALUM' : null)
  if (!affiliation) return { skip: 'not_on_roster' }
  return {
    record: {
      external_id: c.lookup_id?.trim() || c.id,
      email,
      first_name: c.first ?? '',
      last_name: c.last ?? '',
      affiliation,
      class_year: classYear,
      degree: ed?.degree ?? '',
      major: ed?.majors?.[0] ?? '',
      do_not_contact: c.email?.do_not_email ? 'true' : 'false',
    },
  }
}

/** Pledges and recurring-gift schedules are promises; their payments are the money. Only money counts toward ROI. */
const COMMITMENTS = new Set(['pledge', 'recurringgift', 'matchinggiftpledge', 'plannedgift'])

export function giftRow(g: SkyGift, externalIdBySystemId: Map<string, string>, funds: Map<string, string>, appeals: Map<string, string>): GiftRow | null {
  const externalId = g.constituent_id ? externalIdBySystemId.get(g.constituent_id) : undefined
  if (!externalId) return null
  if (g.type && COMMITMENTS.has(g.type.toLowerCase().replace(/[^a-z]/g, ''))) return null
  const amount = g.amount?.value ?? 0
  const day = g.date?.slice(0, 10)
  if (!(amount > 0) || !day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const split = g.gift_splits?.[0]
  const base = {
    externalId,
    giftDate: new Date(`${day}T00:00:00Z`),
    amountCents: Math.round(amount * 100),
    fund: (split?.fund_id && funds.get(split.fund_id)) || null,
    appeal: (split?.appeal_id && appeals.get(split.appeal_id)) || null,
  }
  // The same key a gifts CSV makes, so a gift loaded from a file before the connection is not counted twice.
  return { ...base, dedupeKey: giftDedupeKey(base) }
}

// ── Writing back ────────────────────────────────────────────────────────────

export type CareerFields = { employer: string | null; title: string | null; start_date: Date | string | null }

const day = (v: Date | string | null) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : '')

/** Changes when the alum's shared employer, title or start date change. Null when there is nothing to write. */
export function careerHash(r: CareerFields): string | null {
  if (!r.employer && !r.title) return null
  return createHash('sha256').update([r.employer ?? '', r.title ?? '', day(r.start_date)].join('|').toLowerCase()).digest('hex').slice(0, 32)
}

/** The note filed on the constituent. Says where it came from and that the alum chose to share it. */
export function careerNote(r: CareerFields, now = new Date()): { summary: string; text: string; date: { y: number; m: number; d: number } } {
  const role = [r.title, r.employer].filter(Boolean).join(' at ')
  const since = day(r.start_date)
  const summary = `Career update: ${role}`.slice(0, 120)
  const text = `${role}${since ? `, since ${since}` : ''}. Reported in NextChapter by the alum, who chose to share career updates with the college.`
  return { summary, text, date: { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() } }
}
