// Two optional questions at the welcome step for people who join a chamber or economic development organization through one of
// its links (owner brief, 2026-12-23): "Are you a transitioning service member or a military spouse?" and the state ties question
// ("Do you have ties to Kentucky?": grew up there, went to school there, family there). Both feed the state grant's target audiences
// (src/lib/workforce/grant-leads.ts). Stored on the profile's journeyDetails.audience ({ military, ties, tiesState, at }), so no
// column is added. Pure and client-safe.

export const MILITARY = [
  { value: 'service_member', label: 'Service member' },
  { value: 'military_spouse', label: 'Military spouse' },
  { value: 'neither', label: 'Neither' },
] as const
export type Military = (typeof MILITARY)[number]['value']

export const TIES = [
  { value: 'grew_up', label: 'Grew up there' },
  { value: 'school', label: 'Went to school there' },
  { value: 'family', label: 'Family there' },
  { value: 'none', label: 'None of these' },
] as const
export type Tie = (typeof TIES)[number]['value']

export interface SignupAudience { military: Military | null; ties: Tie[]; tiesState: string | null }

export const AUDIENCE_FIELDS = { military: 'audienceMilitary', ties: 'audienceTies' } as const

/** The answers from the welcome form: one military answer, ties as a comma list ("none" alone wins). Unknown values are dropped. */
export function audienceFromForm(get: (k: string) => unknown, tiesState: string | null): SignupAudience {
  const m = get(AUDIENCE_FIELDS.military)
  const military = MILITARY.find((o) => o.value === m)?.value ?? null
  const raw = typeof get(AUDIENCE_FIELDS.ties) === 'string' ? (get(AUDIENCE_FIELDS.ties) as string).split(',') : []
  const picked = TIES.map((t) => t.value).filter((v) => raw.includes(v))
  const ties: Tie[] = picked.includes('none') ? ['none'] : picked
  return { military, ties, tiesState: ties.length ? tiesState : null }
}

export const answeredAudience = (a: SignupAudience) => a.military !== null || a.ties.length > 0

/** Read back from journeyDetails.audience (any shape: a missing or odd value reads as not answered). */
export function audienceOf(journeyDetails: unknown): SignupAudience {
  const j = journeyDetails && typeof journeyDetails === 'object' ? (journeyDetails as Record<string, unknown>) : {}
  const a = j.audience && typeof j.audience === 'object' ? (j.audience as Record<string, unknown>) : {}
  return audienceFromForm((k) => (k === AUDIENCE_FIELDS.military ? a.military : k === AUDIENCE_FIELDS.ties ? (Array.isArray(a.ties) ? a.ties.join(',') : '') : null), typeof a.tiesState === 'string' ? a.tiesState : null)
}

/** Military audience: a transitioning service member or a military spouse. */
export const isMilitary = (m: string | null | undefined) => m === 'service_member' || m === 'military_spouse'

/** Ties to the state: grew up, went to school or has family there. */
export const hasTies = (ties: readonly string[] | null | undefined) => !!ties?.some((t) => t === 'grew_up' || t === 'school' || t === 'family')
