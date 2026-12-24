// Qualified leads for the state grant (owner brief, 2026-12-23), one rules module. A qualified lead:
//   1. lives outside the grant's home state (the state they gave at sign-up or on a job alert; not given = not a lead),
//   2. is in a target job (a title or industry on the grant's lists, src/lib/workforce/grant-config.ts) OR a target audience
//      (ties to the state, a transitioning service member or military spouse, or mid- to senior-level),
//   3. gave contact information (an email address),
//   4. gave permission to follow up: the welcome step's "Let <org> see my name and follow up with me", the same opt-in on a job
//      alert, or consent "yes" in an imported file. Off unless ticked.
// Each person counts once, by lower-case email, across every source: the earliest qualifying record keeps the lead and its source.
// Anonymous people are in the organization's totals but are never leads. Pure: the loader (grant-program-data.ts) hands it rows.

import { isRoleAddress } from '@/lib/email/generic-address'
import { parseCsv } from '@/lib/warn/csv'
import { US_STATES } from '@/lib/constants/us-states'
import type { GrantProgramConfig } from './grant-config'

export type LeadSource = 'board' | 'campaign' | 'referral' | 'agency' | 'other'

export const LEAD_SOURCES: { key: LeadSource; label: string; note: string }[] = [
  { key: 'board', label: 'Job board', note: 'Signed up on the board or its job alerts' },
  { key: 'campaign', label: 'Campaign links', note: 'Signed up through one of your campaign links' },
  { key: 'referral', label: 'Referrals', note: 'Signed up through a friend’s “Know someone who’d move back?” link' },
  { key: 'agency', label: 'Agency import', note: 'Imported from the ad agency’s form' },
  { key: 'other', label: 'Other', note: 'Other imports, Come home, Suggested on NextChapter and household links' },
]

/** One person from one source, as the rules need them. */
export interface LeadCandidate {
  email: string | null
  source: LeadSource
  /** When they gave permission (or signed up, when later). */
  at: Date
  /** Postal code they gave, or null. */
  state: string | null
  anonymous: boolean
  consent: boolean
  targetJob: boolean
  audience: { ties: boolean; military: boolean; midSenior: boolean }
  /** FIPS of the first board job they engaged with, or null ("No county"). */
  county: string | null
}

export type LeadMiss = 'no_email' | 'anonymous' | 'no_consent' | 'no_location' | 'in_state' | 'not_target'

export const LEAD_MISS_TEXT: Record<LeadMiss, string> = {
  no_email: 'No email address',
  anonymous: 'Anonymous: did not let you see their name',
  no_consent: 'No permission to follow up',
  no_location: 'Did not say which state they live in',
  in_state: 'Lives in the home state',
  not_target: 'Not in a target job or audience',
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

/** Whether a candidate is a qualified lead, and the first rule it misses when not. */
export function checkLead(c: LeadCandidate, cfg: Pick<GrantProgramConfig, 'homeState'>): { lead: true } | { lead: false; miss: LeadMiss } {
  if (!c.email || !EMAIL.test(c.email.trim())) return { lead: false, miss: 'no_email' }
  if (c.anonymous) return { lead: false, miss: 'anonymous' }
  if (!c.consent) return { lead: false, miss: 'no_consent' }
  const st = normalizeState(c.state)
  if (!st) return { lead: false, miss: 'no_location' }
  if (st === cfg.homeState) return { lead: false, miss: 'in_state' }
  if (!c.targetJob && !c.audience.ties && !c.audience.military && !c.audience.midSenior) return { lead: false, miss: 'not_target' }
  return { lead: true }
}

export interface QualifiedLead { email: string; source: LeadSource; at: Date; county: string | null }

/** The qualified leads, each email once (lower case): the earliest qualifying record wins, with its source and county. */
export function qualifiedLeads(cands: LeadCandidate[], cfg: Pick<GrantProgramConfig, 'homeState'>): QualifiedLead[] {
  const ok = cands.filter((c) => checkLead(c, cfg).lead).sort((a, b) => a.at.getTime() - b.at.getTime())
  const seen = new Set<string>()
  const out: QualifiedLead[] = []
  for (const c of ok) {
    const email = c.email!.trim().toLowerCase()
    if (seen.has(email)) continue
    seen.add(email)
    out.push({ email, source: c.source, at: c.at, county: c.county })
  }
  return out
}

// ── Target jobs and audiences ───────────────────────────────────────────

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim()} `

/** A title (or keyword) holding one of the target words, or an industry in the target buckets. */
export function matchesTargetJob(texts: (string | null | undefined)[], industries: (string | null | undefined)[], cfg: Pick<GrantProgramConfig, 'targetTitleWords' | 'targetIndustryBuckets'>): boolean {
  const hay = texts.filter((t): t is string => !!t?.trim()).map(words)
  if (hay.some((h) => cfg.targetTitleWords.some((w) => h.includes(` ${w.trim().toLowerCase()}`)))) return true
  const target = new Set(cfg.targetIndustryBuckets.map((b) => b.toLowerCase()))
  return industries.some((i) => !!i && target.has(i.toLowerCase()))
}

export const isMidSenior = (level: string | null | undefined, cfg: Pick<GrantProgramConfig, 'targetLevels'>) => !!level && cfg.targetLevels.includes(level)

// ── States ──────────────────────────────────────────────────────────────

/** A postal code from "KY", "ky" or "Kentucky"; null when it is not a US state. */
export function normalizeState(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return null
  const up = v.toUpperCase()
  const byCode = US_STATES.find((s) => s.code === up)
  if (byCode) return byCode.code
  return US_STATES.find((s) => s.name.toLowerCase() === v.toLowerCase())?.code ?? null
}

// ── Lead import (Reports › State grant report › Import leads, staff only) ─

export const IMPORT_MAX_ROWS = 5000

export interface ImportRow {
  email: string
  name: string | null
  state: string | null
  target: string | null
  consent: boolean
  sourceDetail: string | null
  isLead: boolean
  reason: string | null
}

export interface ImportResult {
  rows: ImportRow[]
  errors: { line: number; message: string }[]
  /** Rows whose email was already in the file or already imported. */
  duplicates: number
  leads: number
  /** A problem with the whole file (no email column, too many rows): nothing is stored. */
  fileError?: string
}

const YES = new Set(['yes', 'y', 'true', '1', 'x', 'opted in', 'opt in', 'agreed'])
const NO = new Set(['', 'no', 'n', 'false', '0'])
const MILITARY_TEXT = /military|veteran|service ?member|spouse|transitioning/i
const TIES_TEXT = /kentucky|\bky\b|ties|grew up|returner|boomerang|family/i
const LEVEL_TEXT = /mid[- ]?level|senior|manager|director|vice president|\bvp\b|executive/i

/** An imported row's target job or audience column, read against the grant's lists. "Target audience" alone counts as an audience. */
function importTarget(t: string, cfg: GrantProgramConfig): Pick<LeadCandidate, 'targetJob' | 'audience'> {
  const any = /^target audience$/i.test(t)
  return {
    targetJob: /^(yes|y|target job)$/i.test(t) || matchesTargetJob([t], [t], cfg),
    audience: { ties: any || TIES_TEXT.test(t), military: MILITARY_TEXT.test(t), midSenior: LEVEL_TEXT.test(t) },
  }
}

/** Which column holds what: the header names, loosely ("E-mail", "Target job or audience", "Consent to follow up"). */
function columns(header: string[]) {
  const h = header.map((c) => c.toLowerCase().replace(/[^a-z]+/g, ' ').trim())
  const find = (...keys: string[]) => h.findIndex((c) => keys.some((k) => c === k || c.startsWith(`${k} `) || c.includes(` ${k}`)))
  return { email: find('email', 'e mail'), name: find('name', 'full name'), state: find('state'), target: find('target', 'job', 'audience'), consent: find('consent', 'permission', 'opt in', 'follow up'), source: find('source') }
}

/**
 * The file checked row by row: a valid personal email (generic mailboxes such as info@ or careers@ are refused, as in the CRM), a US
 * state when given, consent yes or no. Duplicates (in the file or already imported, by lower-case email) are counted and skipped.
 * A row without consent, outside a target, in the home state or with no state is stored as not-a-lead with the reason.
 */
export function parseLeadImport(text: string, cfg: GrantProgramConfig, already: Set<string>): ImportResult {
  const grid = parseCsv(text.replace(/^\uFEFF/, ''))
  const empty: ImportResult = { rows: [], errors: [], duplicates: 0, leads: 0 }
  if (grid.length < 2) return { ...empty, fileError: 'The file has no rows. Put the column names on the first line and one person on each line after it.' }
  const col = columns(grid[0])
  if (col.email < 0) return { ...empty, fileError: 'The file needs an “email” column. The columns are: email, name (optional), state, target job or audience, consent (yes or no), source.' }
  if (grid.length - 1 > IMPORT_MAX_ROWS) return { ...empty, fileError: `The file has ${(grid.length - 1).toLocaleString('en-US')} rows. Split it into files of ${IMPORT_MAX_ROWS.toLocaleString('en-US')} rows or fewer.` }
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const out: ImportResult = { ...empty }
  const seen = new Set(already)
  grid.slice(1).forEach((r, i) => {
    const line = i + 2
    const email = cell(r, col.email).toLowerCase()
    if (!EMAIL.test(email)) return void out.errors.push({ line, message: `“${email || '(blank)'}” is not an email address.` })
    if (isRoleAddress(email)) return void out.errors.push({ line, message: `${email} is a shared mailbox, not a person. Leave it out or use the person’s own address.` })
    const stateRaw = cell(r, col.state)
    const state = normalizeState(stateRaw)
    if (stateRaw && !state) return void out.errors.push({ line, message: `“${stateRaw}” is not a US state. Use the two-letter code, like OH, or the state’s name.` })
    const consentRaw = cell(r, col.consent).toLowerCase()
    if (!YES.has(consentRaw) && !NO.has(consentRaw)) return void out.errors.push({ line, message: `Consent must be yes or no, not “${cell(r, col.consent)}”.` })
    if (seen.has(email)) return void out.duplicates++
    seen.add(email)
    const target = cell(r, col.target).slice(0, 200) || null
    const consent = YES.has(consentRaw)
    const cand: LeadCandidate = { email, source: 'agency', at: new Date(), state, anonymous: false, consent, ...importTarget(target ?? '', cfg), county: null }
    const check = checkLead(cand, cfg)
    if (check.lead) out.leads++
    out.rows.push({
      email, name: cell(r, col.name).slice(0, 120) || null, state, target, consent, sourceDetail: cell(r, col.source).slice(0, 120) || null,
      isLead: check.lead, reason: check.lead ? null : LEAD_MISS_TEXT[check.miss],
    })
  })
  return out
}

/** An imported row as a lead candidate, re-checked with the current rules at report time. */
export function importCandidate(r: { email: string; state: string | null; target: string | null; consent: boolean; source: string; createdAt: Date }, cfg: GrantProgramConfig): LeadCandidate {
  return { email: r.email, source: r.source === 'other' ? 'other' : 'agency', at: r.createdAt, state: r.state, anonymous: false, consent: r.consent, ...importTarget(r.target ?? '', cfg), county: null }
}
