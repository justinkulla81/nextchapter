// Whether importing a roster row would change anything, so a connector that reads a whole population every night
// (Slate, Ellucian) writes only what moved. Pure.

/** A roster member as the database holds them, the fields an import writes. */
export type HeldMember = { externalId: string | null; email: string; firstName: string | null; lastName: string | null; affiliation: string; classYear: number | null; degree: string | null; major: string | null; school: string | null; department: string | null; lastKnownEmployer: string | null; lastKnownTitle: string | null; doNotContact: boolean }

type IncomingRow = { externalId: string; email: string; firstName: string; lastName: string; affiliation: string; classYear?: number | null; degree?: string | null; major?: string | null; school?: string | null; department?: string | null; employer?: string | null; title?: string | null; doNotContact: boolean }

/**
 * True when importing this row would change nothing, so the nightly read of a whole Slate query only writes what moved.
 * A column the query doesn't have (undefined) leaves the roster's value alone, so it can't differ.
 */
export function sameAsHeld(r: IncomingRow, m: HeldMember | undefined): boolean {
  if (!m) return false
  const eq = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  const opt = (v: string | null | undefined, held: string | null) => v === undefined || eq(v, held)
  return (
    eq(m.externalId, r.externalId) && m.email.toLowerCase() === r.email && eq(m.firstName, r.firstName) && eq(m.lastName, r.lastName) &&
    m.affiliation === r.affiliation && (r.classYear === undefined || eq(m.classYear, r.classYear)) && opt(r.degree, m.degree) && opt(r.major, m.major) &&
    opt(r.school, m.school) && opt(r.department, m.department) && opt(r.employer, m.lastKnownEmployer) && opt(r.title, m.lastKnownTitle) &&
    m.doNotContact === r.doNotContact
  )
}
