// Pure wording and rules for filing a competitor's board customer in the CRM (competitor-board-crm.ts). Tested without a database.
import type { CrmOrgType } from '@prisma/client'

/** The organization's own name: the board label up to any note in brackets ("Campus Tulsa (national internships)" → "Campus Tulsa"). */
export function crmOrgName(organization: string): string {
  return organization.split(/\s+\(/)[0].trim().slice(0, 200)
}

/** Public bodies (a county, a city, a development authority, a regional council) are government; the rest nonprofits. */
export function crmOrgType(name: string): CrmOrgType {
  return /\b(county|city|authority|council|commission|state|town|village|municipal)\b/i.test(name) && !/\bchamber\b/i.test(name) ? 'GOVERNMENT' : 'NONPROFIT'
}

export function opportunityTitle(name: string, platform: string): string {
  return `${name}: switch their ${platform} job board to NextChapter`.slice(0, 250)
}

export interface BoardFacts {
  platform: string
  url: string
  jobCount: number | null
  employerCount: number | null
  states: string[]
  checkedAt: Date | null
  boardsPage: string
  /** Live jobs NextChapter carries in the board's states, and those from the board's own employers (compareBoardsWithOurJobs). */
  ourJobCount?: number | null
  ourEmployerJobCount?: number | null
}

const n = (x: number | null) => (x == null ? 'an unknown number of' : x.toLocaleString('en-US'))
/** A board with jobs but no employers read (no sitemap to list them) has an unknown employer count, not zero. */
const employers = (f: BoardFacts) => n(f.employerCount === 0 && f.jobCount ? null : f.employerCount)

/** The next step on the opportunity: what their board is and what to show them. */
export function switchNextStep(f: BoardFacts): string {
  const where = f.states.length ? f.states.join(', ') : 'the US'
  const ours = f.ourJobCount
    ? `NextChapter carries ${n(f.ourJobCount)} jobs in ${where}${f.ourEmployerJobCount ? `, ${n(f.ourEmployerJobCount)} of them from employers on their board` : ''}. `
    : ''
  return `Their ${f.platform} board (${f.url}) lists ${n(f.jobCount)} jobs from ${employers(f)} employers. ${ours}`
    + `Show them the jobs NextChapter carries in ${f.states.length ? f.states.join(', ') : 'their region'} next to their board (comparison: ${f.boardsPage}) and offer to run their board.`
}

export function boardNoteBody(f: BoardFacts): string {
  return [
    `Runs a job board on ${f.platform}, a competitor: ${f.url}`,
    `${n(f.jobCount)} jobs from ${employers(f)} employers${f.checkedAt ? `, read ${f.checkedAt.toISOString().slice(0, 10)}` : ''}.`,
    f.states.length ? `Covers: ${f.states.join(', ')}.` : null,
    f.ourJobCount ? `NextChapter carries ${n(f.ourJobCount)} jobs in ${f.states.length ? f.states.join(', ') : 'the US'}${f.ourEmployerJobCount ? ` (${n(f.ourEmployerJobCount)} from employers on their board)` : ''}.` : null,
    `Board, its employers and the comparison with our jobs: ${f.boardsPage}`,
    'VERIFIED: the board page names its software (Powered by ...); filed by the competitor board tracker.',
  ].filter(Boolean).join('\n')
}
