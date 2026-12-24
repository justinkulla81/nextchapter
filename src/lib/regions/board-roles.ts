// The region board's role quick picks: a few kinds of role an organization recruits for, read from the job title alone with plain
// word rules (no AI, no occupation code), so the same title always lands the same way and a campaign link (?role=engineering) can
// land on one. A title can match more than one pick ("Logistics Engineering Manager"); a pick is a filter, not a partition.
// Pure and client-safe.

export type BoardRole = 'engineering' | 'logistics-management' | 'lab-science'

export const BOARD_ROLES: { key: BoardRole; label: string }[] = [
  { key: 'engineering', label: 'Engineering' },
  { key: 'logistics-management', label: 'Logistics and distribution management' },
  { key: 'lab-science', label: 'Lab and science' },
]

/**
 * Each pick's rules. `any`: the title must match one; `all`: and each of these too; `not`: and none of these.
 *   - Engineering: an engineer or engineering title, leaving out the titles that use the word for other work (sales and
 *     pre-sales engineers, building, stationary and maintenance engineers, who run a building's plant).
 *   - Logistics and distribution management: a logistics, distribution, warehouse, supply chain, transportation, fulfillment,
 *     inventory, materials management, procurement, fleet or shipping title that is also a management one (manager, supervisor,
 *     director, lead, head, superintendent, vice president, chief).
 *   - Lab and science: a lab or laboratory title, or a scientist, chemist, biologist, microbiologist, research associate,
 *     histotechnologist or quality control analyst, leaving out data and computer scientists (technology work).
 */
const RULES: Record<BoardRole, { any: RegExp; all?: RegExp; not?: RegExp }> = {
  engineering: {
    any: /\b(engineers?|engineering|engr)\b/i,
    not: /\b(sales|pre-?sales|building|stationary|maintenance)\s+engineers?\b/i,
  },
  'logistics-management': {
    any: /\b(logistics|distribution|warehouse|warehousing|supply chain|transportation|fulfil?lment|inventory|materials management|procurement|fleet|shipping)\b/i,
    all: /\b(manager|supervisor|director|lead|head|superintendent|vice president|vp|chief)\b/i,
  },
  'lab-science': {
    any: /\b(lab|labs|laboratory|scientists?|chemists?|chemistry|biologists?|microbiologists?|microbiology|research associate|histotechnologist|histotech|cytotechnologist|quality control (analyst|technician|specialist))\b/i,
    not: /\b(data|computer|decision|research data)\s+scientists?\b/i,
  },
}

/** Whether a title matches one pick. */
export function titleHasRole(title: string, role: BoardRole): boolean {
  const r = RULES[role]
  return r.any.test(title) && (!r.all || r.all.test(title)) && !(r.not && r.not.test(title))
}

/** Every pick a title matches, in list order (most titles match none). */
export const rolesOfTitle = (title: string): BoardRole[] => BOARD_ROLES.filter((r) => titleHasRole(title, r.key)).map((r) => r.key)

export const isBoardRole = (v: string): v is BoardRole => BOARD_ROLES.some((r) => r.key === v)
export const boardRoleLabel = (role: BoardRole) => BOARD_ROLES.find((r) => r.key === role)!.label
