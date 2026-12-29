import { TITLE_LIMIT } from '@/lib/seo/title'

// Title, description and H1 wording for the programmatic page families (one page per state, employer, job...), in one
// place. Each family's phrases come from its cluster in keywords.ts; change the wording here, not on each page, so a
// new page of the family gets the same shape. Titles are written without the " | NextChapter" suffix, fit 60
// characters, and get the suffix from titleMeta (title.ts) only when it fits too.

/** Trim to `max` characters on a word boundary, never mid-word. Used for descriptions. */
function fit(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 20))}…`
}

/**
 * The richest title wording that fits in 60 characters (candidates run richest to plainest; the last is the fallback).
 * The page passes it through titleMeta (title.ts), which adds " | NextChapter" only when the brand fits in 60 too.
 */
function pick(...candidates: string[]): string {
  return candidates.find((c) => c.length <= TITLE_LIMIT) ?? candidates[candidates.length - 1]
}

/** /unemployment-benefits/[state] */
export const unemploymentStateSeo = (state: string) => ({
  // Severance is in the title because "unemployment and severance in <state>" is a question this page answers with the state's own
  // rule; "[state] unemployment benefits" itself stays the first words. "How to file" stays in the H1.
  title: pick(`${state} Unemployment Benefits and Severance Pay Rules`, `${state} Unemployment Benefits and Severance`, `${state} Unemployment Benefits`),
  h1: `${state} unemployment benefits and severance: amount, weeks and how to file`,
})

/** /layoffs/[state] */
export const layoffsStateSeo = (state: string) => ({
  title: pick(`${state} Layoffs and Job Cuts: Layoff Notice List`, `${state} Layoffs: Layoff Notices and List`, `${state} Layoffs: Layoff Notices`),
  h1: `${state} layoffs: layoff notices and recent layoff list`,
})

/** /layoffs/company/[slug]: the owner of "<company> layoffs". */
// With the year and the numbers (Search Console, 2026-10: "tiaa layoffs 2026" showed at position 8 with no clicks), the title
// answers the search in the result itself; a long name falls back to the plain wording.
export const layoffsCompanySeo = (company: string, facts?: { year: number; workers: number; notices: number }) => ({
  title: pick(
    ...(facts
      ? [
          ...(facts.workers > 0 ? [`${company} Layoffs ${facts.year}: ${facts.workers.toLocaleString('en-US')} Workers, ${facts.notices} ${facts.notices === 1 ? 'Notice' : 'Notices'}`] : []),
          `${company} Layoffs ${facts.year}: Notices and Dates`,
          `${company} Layoffs ${facts.year}`,
        ]
      : []),
    `${company} Layoffs: Notices and Dates`, `${company} Layoffs and Layoff Notices`, `${company} Layoffs`),
  h1: `${company} layoffs: layoff notices and dates`,
})

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * /layoffs/company/[slug] when the page leads with a reported or announced layoff or buyout (no WARN filing): the job count when the
 * report gives one, else the month and year of the report. People search "<company> layoffs october 2026" (Search Console, 2026-10:
 * "marriott layoffs october 2026" ranked 7.9 against 10.4 for "marriott layoffs"), and the old "What Was Announced" said nothing about when.
 * "Reported" is the honest word: many of these are one publisher's report that the company has not confirmed.
 */
export const layoffsAnnouncedTitle = (company: string, lead: { kind: 'buyout' | 'layoff'; date: Date; workers: number | null }): string => {
  const year = lead.date.getUTCFullYear()
  const month = MONTH_NAMES[lead.date.getUTCMonth()]
  const what = lead.kind === 'buyout' ? 'Buyouts' : 'Layoffs'
  return pick(
    // The month is what "<company> layoffs october 2026" matches; the count stays because it answers the search in the result.
    ...(lead.kind === 'layoff' && lead.workers ? [`${company} Layoffs ${month} ${year}: ${lead.workers.toLocaleString('en-US')} Jobs Cut`, `${company} Layoffs ${year}: ${lead.workers.toLocaleString('en-US')} Jobs Cut`] : []),
    `${company} ${what} ${month} ${year}: What Was Reported`,
    `${company} ${what} ${month} ${year}`,
    `${company} ${what} ${year}: What Was Reported`,
    `${company} ${what} ${year}`,
  )
}

/**
 * The tracker's status string for an announcement ("Reported by 1 publisher (CTech) — unconfirmed", "Confirmed by state filing",
 * "SEC 8-K Item 2.05 (restructuring filing)") as a plain sentence fragment. A hand-written summary is passed through as it is.
 */
export const announcedStatus = (summary: string): string => {
  const press = /^Reported by (\d+) publishers?(?: \(([^)]+)\))?( — unconfirmed)?/.exec(summary)
  if (press) {
    const n = Number(press[1])
    if (press[2]) return `Reported by ${press[2]}${press[3] ? '; the company has not confirmed it' : ''}`
    return `Reported by ${n} publisher${n === 1 ? '' : 's'}`
  }
  if (/^Confirmed by state (WARN )?filing/i.test(summary)) return 'Confirmed by a state filing'
  const sec = /^SEC (\d+-K)/.exec(summary)
  if (sec) return `Disclosed in an SEC ${sec[1]} filing`
  return summary.replace(/\.$/, '')
}

/**
 * /layoffs/company/[slug] description when the page leads with a reported or announced layoff (no WARN filing). It opens with the
 * facts a searcher wants (who, how many, when, how firm the report is) rather than the tracker's raw status string, which read
 * "Angi: Reported by 1 publisher (TradingView) — unconfirmed (Nov 3, 2026). What was announced, the source, and ...".
 * `when` is the report date already formatted for display.
 */
export const layoffsAnnouncedDescription = (company: string, lead: { kind: 'buyout' | 'layoff'; summary: string; workers: number | null }, when: string): string => {
  const pct = /(\d+(?:\.\d+)?)% of staff/.exec(lead.summary)
  const what = lead.kind === 'buyout' ? 'buyouts' : 'layoffs'
  const size = lead.kind === 'layoff'
    ? [lead.workers ? `${lead.workers.toLocaleString('en-US')} jobs cut` : null, pct ? `${pct[1]}% of staff` : null].filter(Boolean)
    : []
  const head = size.length > 0
    ? `${company} ${what}: ${size.length === 2 ? `${size[0]} (${size[1]})` : size[0]}, reported ${when}.`
    : `${company} ${what}, reported ${when}.`
  const status = announcedStatus(lead.summary.replace(/\s*·\s*\d+(?:\.\d+)?% of staff/, ''))
  return fitDescription(`${head} ${status}. Benefits, severance, COBRA and local help.`, 160)
}

/** /network/company/[slug]: workers laid off from the company, kept off the "<company> layoffs" phrase /layoffs/company owns. */
export const networkCompanySeo = (company: string) => ({
  title: pick(`${company} Laid-Off Workers: Jobs and Benefits`, `${company} Laid-Off Workers: Jobs, Benefits, Retraining`, `${company} Laid-Off Workers`),
  h1: `${company} laid-off workers: jobs, benefits and retraining`,
})

/** "1 Open Role", "12 Open Roles": the count with the right noun, in the case a title needs. */
export const openRolesLabel = (n: number, lower = false) => {
  const text = `${n.toLocaleString('en-US')} Open Role${n === 1 ? '' : 's'}`
  return lower ? text.toLowerCase() : text
}

/** /employers/[slug]: jobs and pay; the layoff record sits on /layoffs/company. */
export const employerSeo = (company: string, openRoles: number | null) => ({
  // People look an employer up as "<employer> careers" or "<employer> jobs" (Search Console, 2026-10: "gathering littles careers"), so both words lead the title.
  title: pick(
    ...(openRoles && openRoles > 0 ? [`${company} Careers, Jobs and Pay: ${openRolesLabel(openRoles)}`, `${company} Careers and Jobs: ${openRolesLabel(openRoles)}`] : []),
    `${company} Careers and Jobs`,
    `${company} Jobs`,
  ),
  h1: `${company}: jobs, salaries and hiring`,
})

/** /workforce-boards/[state] */
export const workforceStateSeo = (state: string) => ({
  title: pick(`${state} Workforce Boards and American Job Centers`, `${state} Workforce Development Boards`),
  h1: `${state} workforce development boards and American Job Centers`,
})

/** /workforce-boards/[state]/[board] */
export const workforceBoardSeo = (board: string, code: string) => ({
  title: pick(/workforce|board/i.test(board) ? `${board}: Counties and Job Centers, ${code}` : `${board} Workforce Board: Counties and Job Centers, ${code}`, `${board}: Job Centers, ${code}`, board),
  h1: /workforce|board/i.test(board) ? board : `${board} workforce board`,
})

/** /rapid-response/[state] */
export const rapidResponseStateSeo = (state: string) => ({
  title: pick(`${state} Rapid Response: Layoff Support for Employers`, `${state} Rapid Response and Layoff Support`),
  h1: `${state} rapid response: layoff support for employers`,
})

/** /higher-education/[state] */
export const higherEdStateSeo = (state: string) => ({
  title: pick(`${state} Colleges: Career Services and Alumni Support`, `${state} Colleges and Career Services`, `${state} Colleges`),
  h1: `${state} colleges: career services and alumni support`,
})


const MIN_DESCRIPTION = 110

/** A meta description of at most `max` characters: the whole text, else its first sentences that fit, else a trim. */
export function fitDescription(text: string, max = 160): string {
  if (text.length <= max) return text
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((s) => s.trim()) ?? []
  let out = ''
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s
    if (next.length > max) break
    out = next
  }
  // Whole sentences only when they leave a useful description; a one-line fragment of a long text is trimmed at a word instead.
  return out.length >= MIN_DESCRIPTION ? out : fit(text, max)
}

/** /places/[state]: the owner of "<state> jobs" and "<state> job market". */
export const placeStateSeo = (state: string) => ({
  title: pick(`${state} Jobs and Job Market by County and City`, `${state} Jobs and Job Market`),
  h1: `${state} jobs and job market: layoffs, colleges and workforce help`,
})

/** /places/[state]/county/[county]: the owner of "<county> jobs" and "<county> unemployment". */
export const placeCountySeo = (county: string, code: string) => ({
  title: pick(`${county}, ${code} Jobs, Unemployment and Layoffs`, `${county}, ${code} Jobs and Unemployment`, `${county}, ${code} Jobs`),
  h1: `${county}, ${code} jobs, unemployment and layoffs`,
})

/** /places/[state]/city/[city]: the owner of "<city> jobs" and "<city> layoffs". */
export const placeCitySeo = (city: string, code: string) => ({
  title: pick(`${city}, ${code} Jobs, Layoffs and Employers`, `${city}, ${code} Jobs and Layoffs`, `${city}, ${code} Jobs`),
  h1: `${city}, ${code} jobs, layoffs and employers`,
})

/** /salaries/[slug]: the owner of "<title> salary". */
export const salarySeo = (name: string, median: number | null, payCount: number) => ({
  title: fit(median ? `${name} Salary: Median $${Math.round(median / 1000)}k, Pay Range` : `${name} Salary and Pay Range`, 60),
  h1: median ? `${name} salary: median $${Math.round(median).toLocaleString('en-US')} a year` : `${name} salary and pay range`,
  description: fitDescription(
    median
      ? `${name} pay from ${payCount.toLocaleString('en-US')} open job listings that state it: the typical range, median and the states that pay most. Plus current ${name.toLowerCase()} jobs.`
      : `What ${name.toLowerCase()} roles pay, from current job listings, and the open jobs to apply to.`,
    160,
  ),
})

/** /jobs/title/[slug]: the owner of "<title> jobs". */
export const titleJobsSeo = (name: string, jobs: number) => ({
  title: fit(`${name} Jobs: ${jobs.toLocaleString('en-US')} Open Roles`, 60),
  h1: `${name} jobs: ${jobs.toLocaleString('en-US')} open roles`,
  description: fitDescription(`${jobs.toLocaleString('en-US')} open ${name.toLowerCase()} jobs from employers’ own career sites, checked within the last week: pay where listed, top employers and states.`, 160),
})

/** /jobs/title/[slug]/[place]: the owner of "<title> jobs in <city or state>". */
export const titlePlaceJobsSeo = (name: string, place: string, jobs: number, median: number | null) => ({
  title: pick(`${name} Jobs in ${place}: ${jobs.toLocaleString('en-US')} Open Roles`, `${name} Jobs in ${place}: ${jobs.toLocaleString('en-US')} Open`, `${name} Jobs in ${place}`),
  h1: `${name} jobs in ${place}: ${jobs.toLocaleString('en-US')} open roles`,
  description: fitDescription(
    `${jobs.toLocaleString('en-US')} open ${name.toLowerCase()} jobs in ${place} from employers’ own career sites, checked within the last week.${median ? ` Median listed pay is about $${Math.round(median / 1000)}k a year.` : ''} Top employers and nearby places.`,
    160,
  ),
})

/** /jobs/title/[slug]/remote: the owner of "remote <title> jobs". */
export const titleRemoteJobsSeo = (name: string, jobs: number, median: number | null) => ({
  title: pick(`Remote ${name} Jobs: ${jobs.toLocaleString('en-US')} Open Roles`, `Remote ${name} Jobs: ${jobs.toLocaleString('en-US')} Open`, `Remote ${name} Jobs`),
  h1: `Remote ${name.toLowerCase()} jobs: ${jobs.toLocaleString('en-US')} open roles`,
  description: fitDescription(
    `${jobs.toLocaleString('en-US')} fully remote ${name.toLowerCase()} jobs from employers’ own career sites, checked within the last week.${median ? ` Median listed pay is about $${Math.round(median / 1000)}k a year.` : ''} Top employers and other remote roles.`,
    160,
  ),
})

/** /jobs/type/[type]: remote, hybrid, contract, part-time and interim professional jobs. */
export const jobTypeSeo = (name: string, noun: string, jobs: number) => ({
  title: fit(`${name} Professional Jobs: ${jobs.toLocaleString('en-US')} Open Roles`, 60),
  h1: `${name} professional jobs: ${jobs.toLocaleString('en-US')} open roles`,
  description: fitDescription(`${jobs.toLocaleString('en-US')} open ${noun} jobs for experienced professionals from employers’ own career sites, checked within the last week. Top titles, states and pay where listed.`, 160),
})

/** /roles/[slug]: the owner of "<role> jobs", "<role> salary" and the acronym ("cro jobs"). The name carries the acronym or the spelled-out form so both are in the title. */
export const roleSeo = (r: { name: string; short: string; spelled: string; variants: string[] }, jobs: number, median: number | null) => {
  const n = jobs.toLocaleString('en-US')
  const also = r.variants.filter((v) => v !== r.short && v !== r.spelled && !r.name.includes(v)).slice(0, 2).join(', ')
  const pay = median ? ` Pay around $${Math.round(median / 1000)}k.` : ''
  return {
    title: pick(`${r.name} Jobs, Salary & Skills: ${n} Open Roles`, `${r.name} Jobs & Salary: ${n} Open Roles`, `${r.name} Jobs and Salary`, `${r.short} Jobs and Salary`, `${r.short} Jobs`),
    h1: r.name.includes(r.spelled) ? `${r.name} jobs: ${n} open roles, pay, industries and skills` : `${r.short} (${r.spelled}) jobs: ${n} open roles, pay, industries and skills`,
    // The facts first, the alternate names next, the list of what the page covers last, so a cut at 160 characters loses the least.
    description: fitDescription(`${n} open ${r.spelled} jobs${also ? ` (also ${also})` : ''}.${pay} Best industries, states, skills and AI skills.`, 160),
  }
}
