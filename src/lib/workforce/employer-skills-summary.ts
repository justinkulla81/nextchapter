// "Share with an employer" (owner, 2026-12-23, Talent › Skills): a one-page, no-names summary of the organization's candidates for one
// member employer: the top skills and how many people have each, how many are moving here or open to a move, and the fields they work
// in. It goes to an employer, outside the organization's staff, so any group under REPORT_MIN_CELL (10) reads "<10"
// (docs/privacy-reporting.md). Shared as a read-only link (a PartnerView with scope
// EMPLOYER_SUMMARY, /i/<slug>/view/<token>) or as copied text, with the way to ask for introductions: each person says yes first.
// Pure and client-safe.

import { countBy, skillsOf, type Person } from './skills-intel'
import { REPORT_MIN_CELL } from '@/lib/privacy/reporting'

export const EMPLOYER_SUMMARY_SCOPE = 'EMPLOYER_SUMMARY'
export const SUMMARY_DAYS = 30

export type SummaryCell = { n: number | null; text: string }
export type EmployerSkillsSummary = {
  people: SummaryCell
  relocating: SummaryCell
  skills: { skill: string; people: SummaryCell }[]
  fields: { label: string; people: SummaryCell }[]
}

export const cell = (n: number, min = REPORT_MIN_CELL): SummaryCell => (n === 0 ? { n: 0, text: '0' } : n < min ? { n: null, text: `<${min}` } : { n, text: n.toLocaleString('en-US') })

/** The summary from the organization's people (loadSupply rows). Counts only; nobody is named or described one by one. */
export function employerSkillsSummary(people: Person[], max = 10, min = REPORT_MIN_CELL): EmployerSkillsSummary {
  const searching = people.filter((p) => !p.landed)
  const have = new Map<string, number>()
  for (const p of searching) for (const s of new Set(skillsOf(p.keywords))) have.set(s, (have.get(s) ?? 0) + 1)
  const skills = [...have.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([skill, n]) => ({ skill, people: cell(n, min) }))
  const fields = countBy(searching.filter((p) => p.target ?? p.function), (p) => p.target ?? p.function, min)
    .slice(0, 6)
    .map((f) => ({ label: f.label, people: f.n === null ? { n: null, text: `<${min}` } : cell(f.n, min) }))
  return { people: cell(searching.length, min), relocating: cell(searching.filter((p) => p.relocating).length, min), skills, fields }
}

/** The same summary as text to paste into an email, with the link and how introductions work. */
export function employerSummaryText(args: { org: string; employer: string; summary: EmployerSkillsSummary; url: string | null; introHow: string }): string {
  const s = args.summary
  return [
    `Talent available through ${args.org}, for ${args.employer}`,
    '',
    `${s.people.text} people looking for work${s.relocating.n !== 0 ? `, ${s.relocating.text} of them moving here or open to a move` : ''}. No names: counts only, and any group under ${REPORT_MIN_CELL} reads "<${REPORT_MIN_CELL}".`,
    '',
    'Top skills:',
    ...(s.skills.length ? s.skills.map((k) => `- ${k.skill}: ${k.people.text} people`) : ['- Not enough résumés yet to count skills.']),
    ...(s.fields.length ? ['', 'Fields they work in:', ...s.fields.map((f) => `- ${f.label}: ${f.people.text}`)] : []),
    '',
    args.introHow,
    ...(args.url ? ['', `The page, kept up to date for ${SUMMARY_DAYS} days: ${args.url}`] : []),
  ].join('\n')
}

/** How the employer asks for introductions: in its Employer view when it is connected, else by replying to the organization. */
export function introHow(org: string, employerViewUrl: string | null): string {
  return employerViewUrl
    ? `To meet people, open your Employer view and request introductions: ${employerViewUrl}. Each person sees your request and says yes or no before you see their name.`
    : `To meet people, reply to ${org} and say which skills you are hiring for. ${org} asks each person first; you see a name only when they say yes.`
}

/** A demo's sample: made-up counts, marked Sample where it is shown. */
export const SAMPLE_SUMMARY: EmployerSkillsSummary = {
  people: cell(86),
  relocating: cell(23),
  skills: [
    { skill: 'Financial analysis', people: cell(42) },
    { skill: 'Project management', people: cell(31) },
    { skill: 'SQL', people: cell(19) },
    { skill: 'Salesforce', people: cell(12) },
    { skill: 'Supply chain', people: cell(3) },
  ],
  fields: [
    { label: 'Finance', people: cell(28) },
    { label: 'Operations', people: cell(21) },
    { label: 'Software and IT', people: cell(14) },
  ],
}
