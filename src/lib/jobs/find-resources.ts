// "Resources" in the redesign (docs/candidate-redesign.md): job boards with the reason each is here, the recruiter
// listing, and short guides. Pure and client-safe. Tests: src/test/find-resources.test.ts.

export interface BoardInput {
  name: string
  url: string
  description: string
}

export interface BoardTile extends BoardInput {
  /** Why this board is here: every one says. */
  why: string
}

/**
 * General boards first, then the ones matched to the member's target industries. Each carries the reason it is listed,
 * so a board never appears as a bare name. A board in both lists shows once.
 */
export function labelBoards(general: BoardInput[], industry: BoardInput[]): BoardTile[] {
  const seen = new Set<string>()
  const out: BoardTile[] = []
  for (const b of general) {
    if (seen.has(b.name)) continue
    seen.add(b.name)
    out.push({ ...b, why: 'Open to every industry.' })
  }
  const industryWhy = 'Matches your target industries.'
  for (const b of industry) {
    if (seen.has(b.name)) continue
    seen.add(b.name)
    out.push({ ...b, why: industryWhy })
  }
  return out
}

/** The executive-recruiter listing line. Not answered yet (no confirmedAt) reads as the choice it is. */
export function recruiterListingLine(confirmed: boolean, optedIn: boolean): string {
  if (!confirmed) return 'You have not chosen yet whether executive recruiters can find you.'
  return optedIn ? 'You are listed with executive recruiters.' : 'You are not listed with executive recruiters.'
}
