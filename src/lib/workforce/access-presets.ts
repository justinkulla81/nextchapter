// Access presets for a workforce organization's invites (owner brief, 2026-12-21): a named, plain-words choice made when
// inviting someone, mapped onto the permissions that already exist. No new permission system: a person preset is a staff seat
// (InstitutionUserRole, plus the read-only workspace for a VIEWER), an organization preset is an ecosystem partner of one kind
// (EcosystemPartner.kind), and the employer preset is a member company whose contact is invited to post jobs.
// Pure and client-safe.

import type { InstitutionUserRole } from '@prisma/client'

export type PersonPresetKey = 'colleague_full' | 'colleague_view' | 'administrator' | 'rapid_response' | 'state_agency'
export type OrgPresetKey = 'county_partner' | 'neighbor_region' | 'econ_dev_partner' | 'higher_ed_partner'
export type PresetKey = PersonPresetKey | OrgPresetKey | 'employer_poster'

export interface PersonPreset {
  key: PersonPresetKey
  label: string
  sees: string
  does: string
  role: InstitutionUserRole
  workspace: string | null
  // Words a spreadsheet's "role" or "access" column may use for this preset.
  aliases: string[]
}

export interface OrgPreset {
  key: OrgPresetKey
  label: string
  sees: string
  does: string
  kind: string
  aliases: string[]
}

export const PERSON_PRESETS: PersonPreset[] = [
  {
    key: 'colleague_full',
    label: 'Colleague (full)',
    sees: 'Every hub: people, member companies, jobs, the local market, reports and partners.',
    does: 'Adds jobs, opens layoff seats, invites partners. Admin settings stay with you.',
    role: 'WORKFORCE_PARTNER',
    workspace: null,
    aliases: ['colleague', 'full', 'program team', 'staff', 'team', 'editor'],
  },
  {
    key: 'colleague_view',
    label: 'Colleague (view only)',
    sees: 'The Talent Hub: people, jobs, the local market and reports.',
    does: 'Nothing they can change.',
    role: 'VIEWER',
    workspace: 'hub',
    aliases: ['view', 'view only', 'viewer', 'read only', 'read-only', 'readonly'],
  },
  {
    key: 'rapid_response',
    label: 'Rapid response team',
    sees: 'Layoff notices in your region, rapid response pages, member companies and their jobs.',
    does: 'Opens layoff seats for a company’s people and approves the jobs employers post.',
    role: 'EMPLOYER_RELATIONS',
    workspace: null,
    aliases: ['rapid response', 'rapid', 'layoffs', 'business services', 'employer relations', 'dislocated worker'],
  },
  {
    key: 'state_agency',
    label: 'State agency',
    sees: 'Your region’s numbers and reports.',
    does: 'Nothing they can change.',
    role: 'VIEWER',
    workspace: 'hub',
    aliases: ['state', 'state agency', 'agency', 'government', 'reports'],
  },
  {
    key: 'administrator',
    label: 'Administrator',
    sees: 'Everything, including Admin: staff, access, branding and settings.',
    does: 'Everything you can do.',
    role: 'INSTITUTION_ADMIN',
    workspace: null,
    aliases: ['admin', 'administrator', 'director', 'owner'],
  },
]

const PARTNER_SEES = 'Their own partner page, and what you choose to share with them (jobs, layoffs, numbers for the region).'

export const ORG_PRESETS: OrgPreset[] = [
  {
    key: 'county_partner',
    label: 'County or city partner',
    sees: PARTNER_SEES,
    does: 'Tells you how they will take part, and refers people to your programs.',
    kind: 'COMMUNITY',
    aliases: ['county', 'city', 'county partner', 'city partner', 'local government', 'municipality', 'community', 'community group'],
  },
  {
    key: 'neighbor_region',
    label: 'Neighboring region or chamber',
    sees: `${PARTNER_SEES} Once they open their own free portal, you can share jobs, events and layoffs both ways.`,
    does: 'Shares their jobs, events and layoffs with you once connected.',
    kind: 'CHAMBER',
    aliases: ['chamber', 'chamber of commerce', 'neighbor', 'neighboring region', 'region', 'other chamber'],
  },
  {
    key: 'econ_dev_partner',
    label: 'Economic development partner',
    sees: PARTNER_SEES,
    does: 'Shares expansion and layoff news, and works the same employers with you.',
    kind: 'ECON_DEV',
    aliases: ['economic development', 'econ dev', 'edo', 'economic development partner', 'workforce board', 'board'],
  },
  {
    key: 'higher_ed_partner',
    label: 'College or university',
    sees: PARTNER_SEES,
    does: 'Offers seats in programs, and sees which skills employers here ask for.',
    kind: 'COLLEGE',
    aliases: ['college', 'university', 'higher ed', 'higher education', 'community college', 'school', 'training provider', 'provider'],
  },
]

export const EMPLOYER_POSTER = {
  key: 'employer_poster' as const,
  label: 'Employer that posts jobs',
  sees: 'Their company’s page, the jobs they post and the people you refer.',
  does: 'Posts jobs to your people. You approve each one before it shows.',
}

export const DEFAULT_PERSON_PRESET: PersonPresetKey = 'colleague_full'
export const DEFAULT_ORG_PRESET: OrgPresetKey = 'county_partner'

const norm = (s: string) => s.trim().toLowerCase().replace(/[()]/g, '').replace(/\s+/g, ' ')

export const personPreset = (key: string): PersonPreset | null => PERSON_PRESETS.find((p) => p.key === key) ?? null
export const orgPreset = (key: string): OrgPreset | null => ORG_PRESETS.find((p) => p.key === key) ?? null

/** The person preset a spreadsheet cell names (its key, label or a common word), or null when it names none. */
export function personPresetFor(cell: string | null | undefined): PersonPreset | null {
  if (!cell?.trim()) return null
  const c = norm(cell)
  return PERSON_PRESETS.find((p) => p.key === c.replace(/ /g, '_') || norm(p.label) === c || p.aliases.includes(c)) ?? null
}

/**
 * The organization kind a spreadsheet's "type" cell names: an organization preset's words first, then any ecosystem kind's key
 * or label. Null when the cell names none.
 */
export function orgKindFor(cell: string | null | undefined, ecoKinds: readonly { key: string; label: string }[]): { kind: string; preset: OrgPreset | null } | null {
  if (!cell?.trim()) return null
  const c = norm(cell)
  const p = ORG_PRESETS.find((x) => x.key === c.replace(/ /g, '_') || norm(x.label) === c || x.aliases.includes(c))
  if (p) return { kind: p.kind, preset: p }
  const k = ecoKinds.find((x) => x.key.toLowerCase() === c.replace(/ /g, '_') || norm(x.label) === c)
  return k ? { kind: k.key, preset: ORG_PRESETS.find((x) => x.kind === k.key) ?? null } : null
}
