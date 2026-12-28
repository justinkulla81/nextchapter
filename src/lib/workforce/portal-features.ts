// Feature switches of a workforce organization's portal (owner, 2026-12-22: the 9-section portal). Features built for other
// buyers (outplacement, workforce boards' rapid response, training programs) stay in the product behind a switch instead of being
// removed: a chamber starts with them off, a workforce board with its own on. A switched-off sub-section is hidden from the
// navigation and listed in Settings › Features. Stored per organization in Institution.enabledFeatures.portalFeatures (only the
// choices an admin made; everything else follows the defaults for the organization's type). Pure: no database.

import type { InstitutionOrgType } from '@prisma/client'

export const PORTAL_FEATURES = {
  outplacement: {
    label: 'Outplacement',
    line: 'Adds Talent › Outplacement: free seats for one employer’s laid-off staff, a benefits guide (unemployment, COBRA, training money) and counts of who landed for the employer.',
  },
  coaching: {
    label: 'Coaching',
    line: 'Adds Talent › Coach view: a coach sees the clients who chose to share their search.',
  },
  rapidResponse: {
    label: 'Rapid response',
    line: 'Adds Talent › Rapid response: federal job-training offers for each layoff with a public sign-up page, WIOA participants and intake, and the layoff data feed.',
  },
  programs: {
    label: 'Programs and training',
    line: 'Adds Talent › Programs: cohorts, the AI skills challenge, the training catalog, assign rules, enrollments and corporate clients.',
  },
  internships: {
    label: 'Internships',
    line: 'Adds Talent › Internships: student internships with member employers.',
  },
  retention: {
    label: 'Retention',
    line: 'Adds Talent › Retention: check-ins with people who landed and the share who stayed in the region (shown once 10 hires are known).',
  },
  businessAttraction: {
    label: 'Business attraction',
    line: 'Adds Employers › Expansion leads and Pitch builder: companies expanding and a one-page pitch built from your region’s data.',
  },
  grantApplications: {
    label: 'Grant applications',
    line: 'Adds the applications list to Funding: track the grants you apply for and partners’ match money.',
  },
} as const satisfies Record<string, { label: string; line: string }>

export type PortalFeature = keyof typeof PORTAL_FEATURES
export const PORTAL_FEATURE_KEYS = Object.keys(PORTAL_FEATURES) as PortalFeature[]
export const isPortalFeature = (v: unknown): v is PortalFeature => typeof v === 'string' && v in PORTAL_FEATURES

// What each kind of organization starts with. A chamber or economic development group: grant applications only. A workforce
// board: its own work (rapid response, outplacement, coaching, programs) and grant applications.
const BOARD_DEFAULTS: readonly PortalFeature[] = ['rapidResponse', 'outplacement', 'coaching', 'programs', 'grantApplications']
const CHAMBER_DEFAULTS: readonly PortalFeature[] = ['grantApplications']

export function defaultPortalFeatureOn(orgType: InstitutionOrgType | null | undefined, key: PortalFeature): boolean {
  return (orgType === 'WORKFORCE_BOARD' ? BOARD_DEFAULTS : CHAMBER_DEFAULTS).includes(key)
}

/** Every switch for this organization: its own choice where it made one, else the default for its type. */
export function portalFeaturesOf(enabledFeatures: unknown, orgType: InstitutionOrgType | null | undefined): Record<PortalFeature, boolean> {
  const raw = (enabledFeatures as { portalFeatures?: Record<string, unknown> } | null | undefined)?.portalFeatures
  const out = {} as Record<PortalFeature, boolean>
  for (const k of PORTAL_FEATURE_KEYS) out[k] = typeof raw?.[k] === 'boolean' ? (raw[k] as boolean) : defaultPortalFeatureOn(orgType, k)
  return out
}

/** enabledFeatures with one switch set; every other setting is kept as it was. */
export function withPortalFeature(enabledFeatures: unknown, key: PortalFeature, on: boolean): Record<string, unknown> {
  const base = (enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {}) as Record<string, unknown>
  const cur = { ...((base.portalFeatures as Record<string, unknown> | undefined) ?? {}) }
  cur[key] = on
  return { ...base, portalFeatures: cur }
}
