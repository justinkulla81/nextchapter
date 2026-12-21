// The year's report for an economic development organization's funders and the state (owner, 2026-12-21): one PDF from the State
// grant report. A cover, then recruited households and moves (each level on its own, side by side), people reached, campaigns,
// layoffs and rapid response, jobs on the region board, employers and members, and partners. Pure: annual-report-data.ts reads
// the rows, annual-report-pdf.tsx draws the pages, and the privacy rule is tested here.
//
// Privacy (src/lib/privacy/reporting.ts): every count of people under 10 is withheld and no one is named. Counts of organizations
// (employers, partners), public WARN filings and job postings are not people and print as they are. Every figure carries a one-line
// source and the date it was read.

import { reportCountText } from '@/lib/privacy/reporting'
import type { MoveSection, Period } from './edo-reports'
import { aiAnnualFigures, type AiWorkforce } from './ai-retraining'
import { SUGGESTED_TITLE, suggestedLines, type SuggestedCounts } from '@/lib/regions/relocation-prompt'

const fmtDay = (d: Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(d)
const num = (n: number) => n.toLocaleString('en-US')

/** The calendar year `back` years before the one holding `now`; the current year runs to `now`. */
export function yearPeriod(now: Date, back = 0): Period & { year: number; toDate: Date } {
  const year = now.getUTCFullYear() - back
  const from = new Date(Date.UTC(year, 0, 1))
  const to = new Date(Date.UTC(year + 1, 0, 1))
  const toDate = back === 0 ? now : new Date(to.getTime() - 86_400_000)
  return { year, from, to, toDate, label: back === 0 ? `${year} (January 1 to ${fmtDay(now)})` : `${year}` }
}

/** One figure: what it counts, the number as printed, and where it comes from. */
export interface AnnualFigure { label: string; value: string; source: string }
export interface AnnualSection { key: string; title: string; figures: AnnualFigure[]; note?: string }

export interface AnnualReportInput {
  orgName: string
  regionName: string | null
  period: Period & { year: number; toDate: Date }
  builtAt: Date
  /** Moves and hires from the mover check-ins, under the privacy rule; null before check-ins exist. */
  moves: MoveSection | null
  people: { reached: number; signedUp: number; resumes: number; qualified: number; applications: number; hires: number }
  /** `alumni`: colleges' "Come home" alumni campaigns, kept out of the other figures and printed on their own line. */
  campaigns: { links: number; visits: number; signups: number; trackingFrom: string; alumni?: { links: number; signups: number } }
  /** "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): its own lines, never added to the campaign figures. */
  suggested?: { counts: SuggestedCounts; sample: boolean } | null
  layoffs: { notices: number; workers: number; states: string[] }
  rapid: { responses: number; reached: number }
  jobs: { live: number | null; board: string | null; readAt: Date }
  employers: { members: number; connected: number; hiring: number }
  members: { total: number; joinedInYear: number }
  partners: { total: number; byKind: { kind: string; n: number }[]; claimed: number }
  /** AI and your workforce (./ai-retraining.ts), as it stands on the day the report is built; absent when no region is set. */
  ai?: AiWorkforce | null
}

export interface AnnualReport {
  title: string
  orgName: string
  periodLabel: string
  builtLabel: string
  privacyNote: string
  sections: AnnualSection[]
}

const PEOPLE = (n: number) => reportCountText(n)
const KIND_LABELS: Record<string, string> = { COLLEGE: 'Colleges', EMPLOYER: 'Employers', PROVIDER: 'Training providers', COMMUNITY: 'Community organizations', OTHER: 'Other' }

/** Assembles the report: the privacy rule on every count of people, and a source line on every figure. */
export function buildAnnualReport(i: AnnualReportInput): AnnualReport {
  const span = `${fmtDay(i.period.from)} to ${fmtDay(i.period.toDate)}`
  const built = fmtDay(i.builtAt)
  const ours = (what: string) => `NextChapter: ${what}, ${span}. Read ${built}.`
  const sections: AnnualSection[] = []

  sections.push({
    key: 'moves',
    title: 'Recruited households and moves',
    figures: i.moves
      ? [
          ...i.moves.lines.map((l) => ({ label: l.label, value: l.text, source: ours(`relocator check-ins 30, 90 and 180 days after sign-up; ${l.note.replace(/\.$/, '').toLowerCase()}`) })),
          { label: 'People sent a check-in', value: i.moves.asked, source: ours('people who lived outside the region at sign-up and planned to move, sent at least one check-in') },
        ]
      : [{ label: 'Recruited households', value: 'Not collected yet', source: `Relocator check-ins start 30 days after sign-up. Read ${built}.` }],
    note: i.moves ? `Each level is counted on its own and never added together. Recruited households are counted as: ${i.moves.ruleLabel.toLowerCase()}.` : undefined,
  })

  sections.push({
    key: 'people',
    title: 'People reached',
    figures: [
      { label: 'Reached (added to the list)', value: PEOPLE(i.people.reached), source: ours('people added to the organization’s list') },
      { label: 'Signed up', value: PEOPLE(i.people.signedUp), source: ours('people who joined through the organization') },
      { label: 'Uploaded a résumé', value: PEOPLE(i.people.resumes), source: ours('first résumé uploaded') },
      { label: 'Qualified interest', value: PEOPLE(i.people.qualified), source: ours('signed up, lives outside the region, open to moving, résumé on file') },
      { label: 'Applications', value: PEOPLE(i.people.applications), source: ours('applications made through NextChapter by the organization’s people') },
      { label: 'Hired (reported)', value: PEOPLE(i.people.hires), source: ours('reported a new role; only people who share their outcome') },
    ],
  })

  sections.push({
    key: 'campaigns',
    title: 'Campaigns and visits',
    figures: [
      { label: 'Campaign links', value: num(i.campaigns.links), source: `The organization’s campaign links in Reports › Campaign report. Read ${built}.` },
      { label: 'Visits from campaign links', value: num(i.campaigns.visits), source: ours(`page visits through the links, counted from ${i.campaigns.trackingFrom}`) },
      { label: 'Sign-ups from campaign links', value: PEOPLE(i.campaigns.signups), source: ours(`sign-ups through the links, counted from ${i.campaigns.trackingFrom}`) },
      ...(i.campaigns.alumni?.links
        ? [{ label: 'Sign-ups from alumni campaigns', value: PEOPLE(i.campaigns.alumni.signups), source: ours(`alumni of ${i.campaigns.alumni.links === 1 ? 'a partner college' : `${i.campaigns.alumni.links} partner colleges`} living outside the region, through each college’s “Come home” link or invitation`) }]
        : []),
      ...(i.suggested
        ? suggestedLines(i.suggested.counts).map((l) => ({
            label: `${SUGGESTED_TITLE}: ${l.label.toLowerCase()}`,
            value: l.text,
            source: i.suggested!.sample ? `Sample figures for the demo. Read ${built}.` : ours(`job seekers anywhere on NextChapter who said they would move, whose field is hiring in the region; ${l.note.replace(/\.$/, '').toLowerCase()}`),
          }))
        : []),
    ],
  })

  sections.push({
    key: 'layoffs',
    title: 'Layoffs and rapid response',
    figures: [
      { label: 'Layoff notices in the region', value: num(i.layoffs.notices), source: `State WARN filings${i.layoffs.states.length ? ` (${i.layoffs.states.join(', ')})` : ''} in the region’s counties, ${span}. Read ${built}.` },
      { label: 'Workers in those notices', value: num(i.layoffs.workers), source: `The headcounts the same WARN filings report, ${span}. Read ${built}.` },
      { label: 'Rapid responses opened', value: num(i.rapid.responses), source: ours('layoff responses the organization opened') },
      { label: 'People reached by rapid response', value: PEOPLE(i.rapid.reached), source: ours('people given a seat through those responses') },
    ],
  })

  sections.push({
    key: 'jobs',
    title: 'Jobs on the board',
    figures: [
      i.jobs.live === null
        ? { label: 'Open jobs on the region board', value: 'No region board yet', source: `A region board is set up for an organization’s counties. Read ${built}.` }
        : { label: `Open jobs on the ${i.jobs.board ?? 'region'} board`, value: num(i.jobs.live), source: `NextChapter region job board: open, public postings in the region’s counties on ${fmtDay(i.jobs.readAt)} (a count on that day, not over the year).` },
    ],
  })

  sections.push({
    key: 'employers',
    title: 'Employers and members',
    figures: [
      { label: 'Member employers', value: num(i.employers.members), source: `The organization’s member companies. Read ${built}.` },
      { label: 'Member employers with a hiring login', value: num(i.employers.connected), source: `Member companies that connected a NextChapter hiring account. Read ${built}.` },
      { label: 'Member employers hiring', value: num(i.employers.hiring), source: `Member companies marked as hiring. Read ${built}.` },
      { label: 'People on the organization’s list', value: PEOPLE(i.members.total), source: `NextChapter: everyone on the list, not opted out. Read ${built}.` },
      { label: 'Joined this year', value: PEOPLE(i.members.joinedInYear), source: ours('people who joined') },
    ],
  })

  sections.push({
    key: 'partners',
    title: 'Partners',
    figures: [
      { label: 'Partners', value: num(i.partners.total), source: `The organization’s partners in Partner Hub. Read ${built}.` },
      ...i.partners.byKind.map((k) => ({ label: KIND_LABELS[k.kind] ?? k.kind, value: num(k.n), source: `Partners of this kind in Partner Hub. Read ${built}.` })),
      { label: 'Partners who claimed their page', value: num(i.partners.claimed), source: `Partners who accepted the invitation. Read ${built}.` },
    ],
  })

  const ai = i.ai ? aiAnnualFigures(i.ai) : []
  if (ai.length) {
    sections.push({ key: 'ai', title: 'AI and the region’s workforce', figures: ai, note: `White-collar jobs (SOC groups 11 to 29), as read on ${built}. AI exposure measures AI use seen at work now, not a forecast of job loss.` })
  }

  return {
    title: `${i.period.year} report to funders and the state`,
    orgName: i.orgName,
    periodLabel: `${i.regionName ? `${i.regionName} · ` : ''}${i.period.label}`,
    builtLabel: `Built ${built} by NextChapter`,
    privacyNote: 'Counts of fewer than 10 people are not shown, and no one is named. Organizations, public layoff filings and job postings are counted as they are.',
    sections,
  }
}
