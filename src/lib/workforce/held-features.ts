// Features on hold (owner, 2026-12-21): built, but hidden until an organization needs them, so they cost no staff time to keep
// running and nobody is offered what is not ready to sell. Every hold lives here, off by default, turned on per organization in
// Institution.enabledFeatures.heldFeatures (support admin: https://launchyournextchapter.com/support/admin/institutions). The code
// behind each one stays; only its entry points check heldFeatureOn. Pure: no database.

export const HELD_FEATURES = {
  boardDomainSelfServe: {
    label: 'Her own web address, set up herself (Admin › Branding)',
    note: 'Hidden from the organization. Support admin can still set the address up for it.',
  },
  proCareersPage: {
    label: 'Member company careers page (Hiring plan)',
    note: 'The member company’s careers page on the organization’s site.',
  },
  applicantTracker: {
    label: 'Applicant tracker tab for member companies on Free',
    note: 'Off: a company on Free does not see the Applicants tab (a paid plan that includes it still does).',
  },
  internshipOnboarding: {
    label: 'Student internship onboarding and the intern cohort view',
    note: 'Dev preview only today; nothing links to them.',
  },
  newcomerApplyThrough: {
    label: '“Apply through <organization>” on newcomer incentives',
    note: 'The welcome page’s “Am I eligible?” check stays on either way.',
  },
} as const satisfies Record<string, { label: string; note: string }>

export type HeldFeature = keyof typeof HELD_FEATURES
export const HELD_FEATURE_KEYS = Object.keys(HELD_FEATURES) as HeldFeature[]
export const isHeldFeature = (v: unknown): v is HeldFeature => typeof v === 'string' && v in HELD_FEATURES

/** Whether the organization has turned this held feature on. Off unless enabledFeatures.heldFeatures[key] is exactly true. */
export function heldFeatureOn(enabledFeatures: unknown, key: HeldFeature): boolean {
  const held = (enabledFeatures as { heldFeatures?: Record<string, unknown> } | null | undefined)?.heldFeatures
  return held?.[key] === true
}

/** enabledFeatures with one held feature turned on or off; every other setting is kept as it was. */
export function withHeldFeature(enabledFeatures: unknown, key: HeldFeature, on: boolean): Record<string, unknown> {
  const base = (enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {}) as Record<string, unknown>
  const held = { ...((base.heldFeatures as Record<string, unknown> | undefined) ?? {}) }
  if (on) held[key] = true
  else delete held[key]
  return { ...base, heldFeatures: held }
}
